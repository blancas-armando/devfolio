import { beforeEach, expect, it, vi } from 'vitest';
import { getComps, median, nearestInSize } from './comps.js';
import { getCompanyProfile, getQuote, type CompanyProfile } from './market.js';
import { yahooFinance } from './market/client.js';

vi.mock('./market.js');

const company = (symbol: string, billions: number, name = symbol) => ({ symbol, name, marketCap: { raw: billions * 1e9 } });

beforeEach(() => { vi.resetAllMocks(); });

it('picks the companies nearest in size, one per company and no tiny ones', () => {
  const list = [
    company('GOOG', 3500, 'Alphabet Inc.'), company('META', 1900), company('RDDT', 20), company('RDDT-B', 20, 'RDDT'), company('SHELL', 0.5),
    company('BIG', 9000), company('A', 100), company('B', 90), company('C', 80), company('D', 10),
  ];
  expect(nearestInSize(list, { symbol: 'GOOGL', name: 'Alphabet Inc.' }, 3500e9)).toEqual(['META', 'BIG', 'A', 'B', 'C', 'RDDT']);
});

it('takes the middle value', () => {
  expect(median([30, 1, 2])).toBe(2);
  expect(median([1, 2, 4, 100])).toBe(3);
  expect(median([])).toBeNull();
});

it('compares sizes in dollars and leaves out a peer that fails to load', async () => {
  const profile = (symbol: string, marketCap: number, currency = 'USD') =>
    ({ symbol, name: symbol, marketCap, currency, industryKey: 'auto-manufacturers' }) as CompanyProfile;
  vi.mocked(getCompanyProfile).mockImplementation(async symbol => {
    if (symbol === 'F') throw new Error('offline');
    return { '7203.T': profile('7203.T', 42e12, 'JPY'), GM: profile('GM', 75e9), TSLA: profile('TSLA', 1.5e12) }[symbol] ?? null;
  });
  vi.mocked(getQuote).mockResolvedValue({ symbol: 'JPYUSD=X', price: 0.0067, change: 0, changePercent: 0, volume: 0 });
  const industry = vi.spyOn(yahooFinance as unknown as { _fetch: () => Promise<unknown> }, '_fetch')
    .mockResolvedValue({ data: { topCompanies: [company('TSLA', 1500), company('F', 50), company('GM', 75)] } });

  const comps = await getComps('7203.T');
  expect(comps?.peers.map(({ symbol }) => symbol)).toEqual(['TSLA', 'GM']);

  expect((await getComps('GM', ['TSLA']))?.isOwnChoice).toBe(true);
  expect(industry).toHaveBeenCalledTimes(1);
  await expect(getComps('GM', ['F'])).rejects.toThrow('offline');
  expect(await getComps('NOPE')).toBeNull();
});
