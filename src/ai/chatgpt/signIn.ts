/**
 * Sign in with ChatGPT
 * OAuth in the user's browser with PKCE and a callback on this computer
 * https://developers.openai.com/siwc/token-sharing-open-source/sign-in
 */

import { execFile } from 'node:child_process';
import { createHash, createPublicKey, randomBytes, verify, type JsonWebKey } from 'node:crypto';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { AIProviderError } from '../errors.js';
import {
  API_URL,
  readCredentials,
  requestTokens,
  toSession,
  writeCredentials,
  type Credentials,
} from './credentials.js';

const ISSUER = 'https://auth.openai.com';
const AUTHORIZE_URL = `${ISSUER}/api/accounts/authorize`;
const JWKS_URL = `${ISSUER}/.well-known/jwks.json`;
const CALLBACK_PATH = '/auth/callback';

/** Asks OpenAI to register this app for the user and issue its real client ID */
const REGISTRATION_CLIENT_ID = 'dynamic_agent_client';

const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;

const CALLBACK_PAGE = '<!doctype html><title>DevFolio</title><p>Return to DevFolio to finish signing in. You can close this tab.</p>';

interface IdTokenClaims {
  iss: string;
  aud: string | string[];
  sub: string;
  exp: number;
  nonce: string;
  email?: string;
}

export interface SignInOptions {
  /** Called with the sign-in page address, for when no browser opens */
  onUrl: (url: string) => void;
  /** Register again so another account can be picked */
  useAnotherAccount?: boolean;
  signal?: AbortSignal;
  openPage?: (url: string) => void;
}

export async function signInWithChatGPT({
  onUrl,
  useAnotherAccount = false,
  signal,
  openPage = openBrowser,
}: SignInOptions): Promise<void> {
  const { hostId, ...account } = readCredentials();
  const saved: Credentials = useAnotherAccount ? { hostId } : { hostId, ...account };
  writeCredentials({ hostId, ...account });

  const state = randomToken();
  const nonce = randomToken();
  const codeVerifier = randomToken();

  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const redirectUri = `http://127.0.0.1:${(server.address() as AddressInfo).port}${CALLBACK_PATH}`;

  try {
    const url = `${AUTHORIZE_URL}?${new URLSearchParams({
      ...clientParams(saved),
      ext_agent_host_id: hostId,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: SCOPES,
      resource: API_URL,
      state,
      nonce,
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(codeVerifier).digest('base64url'),
    })}`;
    const callback = waitForCallback(server, state, signal);
    onUrl(url);
    openPage(url);

    const { code, clientId } = readCallback(await callback, saved.clientId);
    // If the next steps fail, trying again must reuse this registration
    writeCredentials({ ...saved, clientId });
    const tokens = await requestTokens({
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
    }).catch((error) => { throw error.code === 'invalid_grant' ? refusedError() : error; });
    const identity = await verifyIdToken(tokens.id_token, clientId, nonce);
    if (saved.subject && saved.subject !== identity.subject) {
      throw new AIProviderError('That is a different ChatGPT account. Choose "use another account" to switch.');
    }
    if (signal?.aborted) throw cancelledError();

    const planDeclined = !tokens.scope.split(' ').includes(PLAN_SCOPE);
    writeCredentials({
      hostId,
      clientId,
      ...identity,
      ...(planDeclined ? { planDeclined } : { session: toSession(tokens) }),
    });
    if (planDeclined) throw declinedError();
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

function clientParams({ clientId, email, planDeclined }: Credentials): Record<string, string> {
  if (!clientId) return { client_id: REGISTRATION_CLIENT_ID, agent_name_hint: 'DevFolio' };
  return {
    client_id: clientId,
    ...(email && { login_hint: email }),
    ...(planDeclined && { prompt: 'consent' }),
  };
}

function waitForCallback(server: Server, state: string, signal?: AbortSignal): Promise<URLSearchParams> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) reject(cancelledError());
    signal?.addEventListener('abort', () => reject(cancelledError()), { once: true });

    server.on('request', (request, response) => {
      const [path, query] = (request.url ?? '').split('?');
      const params = new URLSearchParams(query);
      if (path !== CALLBACK_PATH || params.get('state') !== state) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' });
      response.end(CALLBACK_PAGE, () => resolve(params));
    });
  });
}

function readCallback(params: URLSearchParams, savedClientId?: string): { code: string; clientId: string } {
  const error = params.get('error');
  if (error === 'access_denied') throw declinedError();
  if (error) throw new AIProviderError(`ChatGPT sign-in failed: ${params.get('error_description') ?? error}`);

  const code = params.get('code');
  const issued = params.get('client_id');
  const clientId = savedClientId ?? issued;
  const issuer = params.get('iss') ?? ISSUER;
  if (!code || !clientId || clientId === REGISTRATION_CLIENT_ID || (issued ?? clientId) !== clientId || issuer !== ISSUER) {
    throw new AIProviderError('ChatGPT sign-in returned an incomplete answer. Try again.');
  }
  return { code, clientId };
}

/**
 * Check that OpenAI signed this ID token for this app and this attempt
 */
async function verifyIdToken(
  idToken: string,
  clientId: string,
  nonce: string
): Promise<{ subject: string; email?: string }> {
  const [header, payload, signature] = idToken.split('.');
  const { alg, kid } = decodePart<{ alg: string; kid: string }>(header);
  const { keys } = (await (await fetch(JWKS_URL)).json()) as { keys: (JsonWebKey & { kid?: string })[] };
  const key = keys.find((candidate) => candidate.kid === kid && candidate.kty === 'RSA');
  const isSigned = alg === 'RS256' && !!key && verify(
    'RSA-SHA256',
    Buffer.from(`${header}.${payload}`),
    createPublicKey({ key, format: 'jwk' }),
    Buffer.from(signature, 'base64url')
  );

  const claims = decodePart<IdTokenClaims>(payload);
  const isForUs =
    claims.iss === ISSUER &&
    [claims.aud].flat().join() === clientId &&
    claims.nonce === nonce &&
    claims.exp * 1000 > Date.now();
  if (!isSigned || !isForUs || !claims.sub) {
    throw new AIProviderError('Could not verify the ChatGPT sign-in. Try again.');
  }
  return { subject: claims.sub, email: claims.email };
}

function decodePart<T>(part: string): T {
  return JSON.parse(Buffer.from(part, 'base64url').toString()) as T;
}

function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

function cancelledError(): AIProviderError {
  return new AIProviderError('Sign-in cancelled.');
}

function declinedError(): AIProviderError {
  return new AIProviderError('DevFolio needs your permission to use your ChatGPT plan. Sign in again and allow it.');
}

/** OpenAI answers a free account with a bare "invalid_grant" */
function refusedError(): AIProviderError {
  return new AIProviderError(
    "ChatGPT refused this account. Free accounts can't be used in other apps. If you have a paid plan, try again."
  );
}

function openBrowser(url: string): void {
  const [command, ...args] =
    process.platform === 'darwin' ? ['open', url]
    : process.platform === 'win32' ? ['rundll32', 'url.dll,FileProtocolHandler', url]
    : ['xdg-open', url];
  // The address is on screen too, so a missing browser is not an error
  execFile(command, args, () => {});
}
