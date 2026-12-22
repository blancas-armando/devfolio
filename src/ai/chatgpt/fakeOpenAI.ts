/**
 * A local stand-in for OpenAI's sign-in and API servers, for tests only
 */

import { generateKeyPairSync, createHash, sign } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';

const realFetch = globalThis.fetch;
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

export interface FakeRequest {
  path: string;
  authorization?: string;
  form: URLSearchParams;
  json: Record<string, any>;
}

/**
 * Starts the server, routes fetch to it and gives the test a home folder of its own
 */
export async function startFakeOpenAI() {
  const home = mkdtempSync(join(tmpdir(), 'devfolio-'));
  vi.stubEnv('HOME', home);

  const fake = {
    home,
    requests: [] as FakeRequest[],
    /** What the ID token says, on top of valid defaults */
    claims: {} as Record<string, unknown>,
    scope: 'openid email offline_access resource.invoke chatgpt.tokens.use.direct',
    expiresIn: 3600,
    signingKey: privateKey,
    /** Replies that replace the default ones, by path */
    replies: {} as Record<string, { status: number; body?: object; events?: object[] }>,
    openPage,
    requestsTo: (path: string) => fake.requests.filter((request) => request.path === path),
    close: () => {
      server.close();
      server.closeAllConnections();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
      rmSync(home, { recursive: true });
    },
  };

  let nonce = '';
  let challenge = '';
  let tokenCount = 0;

  /** Plays the user approving the sign-in page in a browser */
  async function openPage(url: string, answer: Record<string, string> = {}): Promise<Response> {
    const { searchParams: page } = new URL(url);
    nonce = page.get('nonce') ?? '';
    challenge = page.get('code_challenge') ?? '';
    const callback = new URLSearchParams({ code: 'code_1', state: page.get('state') ?? '', client_id: 'oaiapp_1', ...answer });
    return realFetch(`${page.get('redirect_uri')}?${callback}`);
  }

  function issueTokens(form: URLSearchParams): { status: number; body: object } {
    const isExchange = form.get('grant_type') === 'authorization_code';
    const verifier = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
    if (isExchange && verifier !== challenge) return { status: 400, body: { error: 'invalid_grant' } };

    tokenCount += 1;
    const claims = {
      iss: 'https://auth.openai.com', aud: 'oaiapp_1', sub: 'user_1', email: 'ada@example.com',
      nonce, exp: Date.now() / 1000 + 3600, ...fake.claims,
    };
    const unsigned = [{ alg: 'RS256', kid: 'key_1' }, claims]
      .map((part) => Buffer.from(JSON.stringify(part)).toString('base64url')).join('.');
    return {
      status: 200,
      body: {
        access_token: `access_${tokenCount}`,
        refresh_token: `refresh_${tokenCount}`,
        id_token: `${unsigned}.${sign('RSA-SHA256', Buffer.from(unsigned), fake.signingKey).toString('base64url')}`,
        expires_in: fake.expiresIn,
        scope: fake.scope,
      },
    };
  }

  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString();
    const path = req.url ?? '';
    const isJson = req.headers['content-type']?.includes('json');
    const form = new URLSearchParams(isJson ? '' : text);
    fake.requests.push({ path, form, json: isJson ? JSON.parse(text) : {}, authorization: req.headers.authorization });

    const reply = fake.replies[path]
      ?? (path.endsWith('/oauth/token') ? issueTokens(form)
        : path.endsWith('/jwks.json') ? { status: 200, body: { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'key_1' }] } }
        : { status: 200, body: {} });
    if ('events' in reply && reply.events) {
      res.writeHead(reply.status, { 'content-type': 'text/event-stream' });
      res.end(reply.events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''));
      return;
    }
    res.writeHead(reply.status, { 'content-type': 'application/json' });
    res.end(JSON.stringify(reply.body));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const { pathname, search } = new URL(input instanceof Request ? input.url : input);
    return realFetch(`${baseUrl}${pathname}${search}`, init);
  });
  return fake;
}

export type FakeOpenAI = Awaited<ReturnType<typeof startFakeOpenAI>>;
