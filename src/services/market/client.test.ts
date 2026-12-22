import { afterEach, expect, it, vi } from 'vitest';
import { quietFetch } from './client.js';

afterEach(() => vi.unstubAllGlobals());

it('stops an unexplained failure before the library prints the address with its session token', async () => {
  vi.stubGlobal('fetch', async () => new Response('Too Many Requests', { status: 429 }));

  await expect(quietFetch('https://query2.finance.yahoo.com/?crumb=secret')).rejects.toThrow(/^Yahoo Finance answered with status 429$/);
});

it('lets the library read a reason, such as an unknown symbol', async () => {
  const body = JSON.stringify({ quoteSummary: { result: null, error: { code: 'Not Found', description: 'Quote not found' } } });
  vi.stubGlobal('fetch', async () => new Response(body, { status: 404 }));

  expect(await (await quietFetch('https://query2.finance.yahoo.com/')).text()).toBe(body);
});
