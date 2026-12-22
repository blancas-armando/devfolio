/**
 * What the AI gets back from its lookups
 */

import { beforeEach, expect, it, vi } from 'vitest';
import { getCryptoQuote, type CryptoQuote } from '../services/crypto.js';
import { compareStocks, findUnknownSymbols, getCompanyProfile, type CompanyProfile } from '../services/market.js';
import { getOptionsOverview } from '../services/options.js';
import { addHolding, getPortfolio, sellShares, sharesOwned } from '../db/portfolio.js';
import type { Portfolio } from '../types/index.js';
import { executeTool } from './executor.js';

vi.mock('../services/market.js');
vi.mock('../services/options.js');
vi.mock('../services/crypto.js');
vi.mock('../db/portfolio.js');

const profile = {
  symbol: 'AAPL', price: 180.123456, currency: 'USD', financialCurrency: 'JPY', marketCap: 1.93e12, revenue: 2e12, peRatio: 32.5, revenueGrowth: 0, pegRatio: null,
  description: 'Makes phones', historicalPrices: [1, 2, 3], historicalData: [{ date: new Date(), close: 1 }],
} as unknown as CompanyProfile;

beforeEach(() => { vi.resetAllMocks(); });

it('sends fundamentals without long lists or missing values', async () => {
  vi.mocked(getCompanyProfile).mockResolvedValue(profile);
  vi.mocked(compareStocks).mockResolvedValue([profile]);
  const expected = { symbol: 'AAPL', price: '$180.12', currency: 'USD', financialCurrency: 'JPY', marketCap: '$1.93T', revenue: '¥2.00T', peRatio: 32.5, revenueGrowth: 0 };

  expect((await executeTool('lookup_stock', { symbol: 'aapl' })).result).toEqual(expected);
  expect((await executeTool('compare_stocks', { symbols: ['AAPL', 'MSFT'] })).result).toEqual({ symbols: ['AAPL'], profiles: [expected] });
});

it('gives the AI the comps table the user would see, without empty columns', async () => {
  const lender = {
    ...profile, sector: 'Financial Services', currency: 'USD', marketCap: 9e11, ytdReturn: 1, oneYearReturn: 2, forwardPE: 14,
    evToEbitda: null, ebitda: null, revenueGrowth: null, returnOnEquity: 17, dividendYield: 2,
  };
  vi.mocked(getCompanyProfile).mockImplementation(async symbol => ({ ...lender, symbol, priceToBook: symbol === 'JPM' ? 2 : 1 }));

  const { result } = await executeTool('get_comps', { symbol: 'JPM', peers: ['BAC'] });
  expect(result).toMatchObject({
    company: { symbol: 'JPM', 'P/Book': '2.0x' }, peerMedian: { 'P/Book': '1.0x' }, summary: 'JPM trades at 2.0x P/Book, 100% above the peer median.',
  });
  expect(JSON.stringify(result)).not.toContain('"Growth"');
});

it('looks up options and crypto, and says when there is nothing', async () => {
  vi.mocked(getCryptoQuote).mockResolvedValueOnce({ symbol: 'BTC', price: 90000, marketCap: null } as CryptoQuote);
  expect((await executeTool('get_crypto', { symbol: 'btc' })).result).toEqual({ symbol: 'BTC', price: 90000 });

  vi.mocked(getCryptoQuote).mockResolvedValueOnce(null);
  expect((await executeTool('get_crypto', { symbol: 'NOPE' })).result).toEqual({ error: 'There is no coin called NOPE' });

  vi.mocked(getOptionsOverview).mockRejectedValueOnce(new Error('Yahoo is down'));
  expect((await executeTool('get_options', { symbol: 'AAPL' })).result).toEqual({ error: 'Yahoo is down' });
});

it('describes the portfolio with units and never adds up different currencies', async () => {
  vi.mocked(getPortfolio).mockResolvedValue({
    holdings: [
      { symbol: 'AAPL', shares: 1, costBasis: 100, currentPrice: 200, value: 200, gain: 100, gainPercent: 100, dayChange: -10, currency: 'USD' },
      { symbol: 'HSBA.L', shares: 10, costBasis: 1000, currentPrice: 1200, value: 12000, gain: 2000, gainPercent: 20, currency: 'GBp' },
    ],
  } as unknown as Portfolio);

  const { result } = await executeTool('show_portfolio', {});
  expect(result).toMatchObject({
    holdings: [
      { value: '$200.00', gainToday: '-$10.00 (-4.76%)', gainSinceBought: '$100.00 (+100.00%)' },
      { price: '1,200.00p', value: '£120.00', gainToday: 'unknown' },
    ],
    totals: [{ currency: 'USD', value: '$200.00' }, { currency: 'GBP', value: '£120.00' }],
  });
});

it('records sales, and says when nothing changed', async () => {
  vi.mocked(sellShares).mockReturnValueOnce(true).mockReturnValueOnce(false);
  vi.mocked(sharesOwned).mockReturnValue(5);

  expect(await executeTool('sell_holding', { symbol: 'aapl', shares: 5 })).toMatchObject({
    result: { sold: 5, sharesLeft: 5 }, changed: 'took 5 AAPL out of your portfolio, 5 left',
  });
  const tooMany = await executeTool('sell_holding', { symbol: 'AAPL', shares: 9 });
  expect(tooMany.result).toEqual({ error: 'The portfolio has 5 AAPL, so nothing was changed' });
  expect(tooMany.changed).toBeUndefined();
});

it('never saves a symbol that does not exist', async () => {
  vi.mocked(findUnknownSymbols).mockResolvedValue(['NETFLIX']);
  for (const [name, args] of [
    ['add_to_watchlist', { symbols: ['NETFLIX'] }], ['add_holding', { symbol: 'NETFLIX', shares: 1, cost_basis: 1 }],
  ] as const) {
    expect(await executeTool(name, args)).toEqual({ name, result: { error: 'There is no symbol NETFLIX, so nothing was saved' } });
  }
  expect(addHolding).not.toHaveBeenCalled();
});
