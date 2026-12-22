/**
 * ChatGPT sign-in credentials
 * Kept in ~/.devfolio/chatgpt.json, readable only by the user
 *
 * ponytail: holds one account at a time, key records by client ID if people ask to switch
 */

import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { AIProviderError, signInAgainError } from '../errors.js';

export const API_URL = 'https://api.openai.com/v1';
const TOKEN_URL = 'https://auth.openai.com/api/accounts/oauth/token';
const REVOKE_URL = 'https://auth.openai.com/api/accounts/oauth/revoke';

const REQUEST_TIMEOUT_MS = 20_000;
const STALE_LOCK_MS = 30_000;
const REFRESH_MARGIN_MS = 60_000;

/** OAuth codes meaning the saved sign-in can never work again */
const DEAD_SESSION_CODES = [
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
];

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export interface Credentials {
  /** Identifies this installation to OpenAI, not the user */
  hostId: string;
  /** Issued on first sign-in and reused after signing out */
  clientId?: string;
  subject?: string;
  email?: string;
  /** Signed in, but without permission to use the plan */
  planDeclined?: boolean;
  session?: Session;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  id_token: string;
  expires_in: number;
  scope: string;
}

export function getCredentialsPath(): string {
  return join(homedir(), '.devfolio', 'chatgpt.json');
}

export function readCredentials(): Credentials {
  const signedOut = { hostId: `urn:uuid:${randomUUID()}` };
  try {
    const saved: unknown = JSON.parse(readFileSync(getCredentialsPath(), 'utf-8'));
    const isObject = typeof saved === 'object' && saved !== null && !Array.isArray(saved);
    return isObject ? { ...signedOut, ...saved } : signedOut;
  } catch {
    return signedOut;
  }
}

export function writeCredentials(credentials: Credentials): void {
  const path = getCredentialsPath();
  const temporary = `${path}.${process.pid}.tmp`;
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    writeFileSync(temporary, JSON.stringify(credentials, null, 2), { mode: 0o600 });
    renameSync(temporary, path);
  } catch {
    throw cannotSaveError();
  }
}

function cannotSaveError(): AIProviderError {
  const folder = dirname(getCredentialsPath());
  return new AIProviderError(`Could not save your ChatGPT sign-in. Check that you can write to ${folder}.`);
}

export function isSignedIn(): boolean {
  return !!readCredentials().session;
}

export function toSession(tokens: TokenResponse): Session {
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

export async function requestTokens(params: Record<string, string>): Promise<TokenResponse> {
  const response = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ ...params, resource: API_URL }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (response.ok) return (await response.json()) as TokenResponse;

  const body = await response.json().catch(() => ({}));
  const code = body.error?.code ?? body.error;
  const detail = body.error_description ?? body.error?.message ?? code ?? 'no details given';
  throw Object.assign(new Error(`sign-in returned ${response.status}: ${detail}`), { code });
}

/**
 * Get a working access token, refreshing it when it is about to expire
 */
export async function getAccessToken(): Promise<string> {
  const { session } = readCredentials();
  if (session && isFresh(session)) return session.accessToken;

  return withLock(async () => {
    // Another DevFolio window may have refreshed while this one waited
    const current = readCredentials();
    if (!current.session || !current.clientId) throw signInAgainError();
    if (isFresh(current.session)) return current.session.accessToken;

    try {
      const refreshed = toSession(await requestTokens({
        grant_type: 'refresh_token',
        client_id: current.clientId,
        refresh_token: current.session.refreshToken,
      }));
      writeCredentials({ ...current, session: refreshed });
      return refreshed.accessToken;
    } catch (error) {
      if (!DEAD_SESSION_CODES.includes((error as { code?: string }).code ?? '')) throw error;
      writeCredentials({ ...current, session: undefined });
      throw signInAgainError();
    }
  });
}

/**
 * Forget a session ChatGPT rejected, so setup starts a new sign-in instead of reusing it
 */
export async function forgetRejectedSession(accessToken: string): Promise<void> {
  await withLock(async () => {
    const { session, ...rest } = readCredentials();
    // Another DevFolio window may have signed in again since
    if (session?.accessToken === accessToken) writeCredentials(rest);
  });
}

/**
 * Forget the tokens and ask OpenAI to revoke them
 * Returns whether OpenAI confirmed it
 */
export async function signOut(): Promise<boolean> {
  return withLock(async () => {
    const { session, ...rest } = readCredentials();
    if (!session || !rest.clientId) return true;

    const revoked = await fetch(REVOKE_URL, {
      method: 'POST',
      body: new URLSearchParams({
        token: session.refreshToken,
        token_type_hint: 'refresh_token',
        client_id: rest.clientId,
      }),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    }).then((response) => response.ok, () => false);

    writeCredentials(rest);
    return revoked;
  });
}

function isFresh(session: Session): boolean {
  return session.expiresAt - REFRESH_MARGIN_MS > Date.now();
}

/**
 * Refresh tokens work once, so only one window at a time may use one
 */
async function withLock<T>(action: () => Promise<T>): Promise<T> {
  const lock = `${getCredentialsPath()}.lock`;

  while (!tryLock(lock)) {
    const heldSince = statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now();
    if (Date.now() - heldSince > STALE_LOCK_MS) rmSync(lock, { recursive: true, force: true });
    else await sleep(100);
  }

  try {
    return await action();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
}

function tryLock(lock: string): boolean {
  try {
    mkdirSync(dirname(lock), { recursive: true, mode: 0o700 });
    mkdirSync(lock);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw cannotSaveError();
  }
}
