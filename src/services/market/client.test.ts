import { afterEach, expect, it, vi } from 'vitest';
import { nullIfUnknownSymbol, quietFetch } from './client.js';

afterEach(() => vi.unstubAllGlobals());

it('stops an unexplained failure before the library prints the address with its session token', async () => {
  vi.stubGlobal('fetch', async () => new Response('Too Many Requests', { status: 429 }));

  await expect(quietFetch('https://query2.finance.yahoo.com/?crumb=secret')).rejects.toThrow(/^Yahoo Finance answered with status 429$/);
});

it('stops the empty options of an unknown symbol before the library prints its own internals', async () => {
  const url = 'https://query2.finance.yahoo.com/v7/finance/options/ZZZZQ';
  vi.stubGlobal('fetch', async () => new Response('{"optionChain":{"result":[],"error":null}}'));
  const error = await quietFetch(url).catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(Error);
  expect(nullIfUnknownSymbol(error)).toBeNull();

  const known = '{"optionChain":{"result":[{"strikes":[],"options":[]}],"error":null}}'; // A stock without options
  vi.stubGlobal('fetch', async () => new Response(known));
  expect(await (await quietFetch(url)).text()).toBe(known);
});

it('lets the library read a reason, such as an unknown symbol', async () => {
  const body = JSON.stringify({ quoteSummary: { result: null, error: { code: 'Not Found', description: 'Quote not found' } } });
  vi.stubGlobal('fetch', async () => new Response(body, { status: 404 }));

  expect(await (await quietFetch('https://query2.finance.yahoo.com/')).text()).toBe(body);
});
