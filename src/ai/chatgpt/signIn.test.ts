/**
 * Sign in with ChatGPT, against a local fake of OpenAI's servers
 */

import { generateKeyPairSync } from 'node:crypto';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getAccessToken, getCredentialsPath, isSignedIn, readCredentials, signOut } from './credentials.js';
import { startFakeOpenAI, type FakeOpenAI } from './fakeOpenAI.js';
import { signInWithChatGPT, type SignInOptions } from './signIn.js';

const TOKEN_PATH = '/api/accounts/oauth/token';
const REVOKE_PATH = '/api/accounts/oauth/revoke';

let openai: FakeOpenAI;
let page: URLSearchParams;

beforeEach(async () => {
  openai = await startFakeOpenAI();
});

afterEach(() => openai.close());

/** Signs in with a user who approves, unless `answer` says otherwise */
function signIn(answer: Record<string, string> = {}, options: Partial<SignInOptions> = {}): Promise<void> {
  return signInWithChatGPT({
    onUrl: (url) => { page = new URL(url).searchParams; },
    openPage: (url) => { void openai.openPage(url, answer); },
    ...options,
  });
}

describe('signing in', () => {
  it('registers DevFolio and saves the session for this user only', async () => {
    await signIn();

    expect(page.get('client_id')).toBe('dynamic_agent_client');
    expect(page.get('agent_name_hint')).toBe('DevFolio');
    expect(page.get('redirect_uri')).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
    expect(readCredentials()).toMatchObject({
      hostId: page.get('ext_agent_host_id'),
      clientId: 'oaiapp_1',
      email: 'ada@example.com',
      session: { accessToken: 'access_1', refreshToken: 'refresh_1' },
    });
    expect(statSync(getCredentialsPath()).mode & 0o777).toBe(0o600);
    expect(readdirSync(join(openai.home, '.devfolio'))).toEqual(['chatgpt.json']);
  });

  it('reuses the registration after signing out', async () => {
    await signIn();
    const hostId = page.get('ext_agent_host_id');
    await signOut();
    await signIn();

    expect(page.get('client_id')).toBe('oaiapp_1');
    expect(page.get('ext_agent_host_id')).toBe(hostId);
    expect(page.has('agent_name_hint')).toBe(false);
  });

  it('explains a refused free account and keeps its registration', async () => {
    openai.replies[TOKEN_PATH] = { status: 400, body: { error: 'invalid_grant' } };
    await expect(signIn()).rejects.toThrow("Free accounts can't be used");

    delete openai.replies[TOKEN_PATH];
    await signIn();
    expect(page.get('client_id')).toBe('oaiapp_1');
  });

  it('registers again for another account', async () => {
    await signIn();
    await signOut();
    openai.claims = { sub: 'user_2' };
    await expect(signIn()).rejects.toThrow('different ChatGPT account');

    await signIn({}, { useAnotherAccount: true });
    expect(page.get('client_id')).toBe('dynamic_agent_client');
    expect(readCredentials().subject).toBe('user_2');
  });

  it.each([
    ['nonce', { nonce: 'replayed' }],
    ['audience', { aud: 'another_app' }],
    ['issuer', { iss: 'https://evil.example' }],
    ['expiry', { exp: 1 }],
  ])('rejects an ID token with the wrong %s', async (_, claims) => {
    openai.claims = claims;
    await expect(signIn()).rejects.toThrow('Could not verify');
    expect(isSignedIn()).toBe(false);
  });

  it('rejects an ID token OpenAI did not sign', async () => {
    openai.signingKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    await expect(signIn()).rejects.toThrow('Could not verify');
  });

  it('ignores a callback that does not carry its state', async () => {
    const statuses: number[] = [];
    await signIn({}, {
      openPage: async (url) => {
        statuses.push((await openai.openPage(url, { state: 'forged' })).status);
        statuses.push((await openai.openPage(url)).status);
      },
    });
    expect(statuses[0]).toBe(404);
    expect(isSignedIn()).toBe(true);
  });

  it('explains when the user says no, and asks again next time', async () => {
    await expect(signIn({ error: 'access_denied' })).rejects.toThrow('needs your permission');

    openai.scope = 'openid email';
    await expect(signIn()).rejects.toThrow('needs your permission');
    expect(isSignedIn()).toBe(false);

    openai.scope = 'openid chatgpt.tokens.use.direct';
    await signIn();
    expect(page.get('prompt')).toBe('consent');
    expect(isSignedIn()).toBe(true);
  });

  it('can be cancelled while the browser is open', async () => {
    const controller = new AbortController();
    const attempt = signIn({}, { signal: controller.signal, openPage: () => controller.abort() });
    await expect(attempt).rejects.toThrow('cancelled');
    expect(isSignedIn()).toBe(false);
  });
});

describe('staying signed in', () => {
  it('reuses a fresh access token', async () => {
    await signIn();
    expect(await getAccessToken()).toBe('access_1');
    expect(openai.requestsTo(TOKEN_PATH)).toHaveLength(1);
  });

  it('uses each refresh token once, even when several requests need it', async () => {
    openai.expiresIn = 0;
    await signIn();
    openai.expiresIn = 3600;

    const tokens = await Promise.all([getAccessToken(), getAccessToken(), getAccessToken()]);

    expect(tokens).toEqual(['access_2', 'access_2', 'access_2']);
    expect(openai.requestsTo(TOKEN_PATH)).toHaveLength(2);
    expect(readCredentials().session?.refreshToken).toBe('refresh_2');
  });

  it('asks to sign in again once the session is dead, but not on an outage', async () => {
    openai.expiresIn = 0;
    await signIn();

    openai.replies[TOKEN_PATH] = { status: 503, body: {} };
    await expect(getAccessToken()).rejects.toThrow('503');
    expect(isSignedIn()).toBe(true);

    openai.replies[TOKEN_PATH] = { status: 400, body: { error: 'invalid_grant' } };
    await expect(getAccessToken()).rejects.toThrow('Type "setup" to sign in again');
    expect(isSignedIn()).toBe(false);
  });
});

describe('signing out', () => {
  it('revokes the session and forgets the tokens', async () => {
    await signIn();
    expect(await signOut()).toBe(true);
    expect(openai.requestsTo(REVOKE_PATH)[0].form.get('token')).toBe('refresh_1');
    expect(isSignedIn()).toBe(false);
  });

  it('says when OpenAI did not confirm it', async () => {
    await signIn();
    openai.replies[REVOKE_PATH] = { status: 503, body: {} };
    expect(await signOut()).toBe(false);
    expect(isSignedIn()).toBe(false);
  });
});
