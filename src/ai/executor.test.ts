/**
 * What the AI gets back from its lookups
 */

import { beforeEach, expect, it, vi } from 'vitest';
import { getCryptoQuote, type CryptoQuote } from '../services/crypto.js';
import { compareStocks, getCompanyProfile, type CompanyProfile } from '../services/market.js';
import { getOptionsOverview } from '../services/options.js';
import { getPortfolio } from '../db/portfolio.js';
import type { Portfolio } from '../types/index.js';
import { executeTool } from './executor.js';

vi.mock('../services/market.js');
vi.mock('../services/options.js');
vi.mock('../services/crypto.js');
vi.mock('../db/portfolio.js');

const profile = {
  symbol: 'AAPL', price: 180.123456, currency: 'USD', peRatio: 32.5, revenueGrowth: 0, pegRatio: null,
  description: 'Makes phones', historicalPrices: [1, 2, 3], historicalData: [{ date: new Date(), close: 1 }],
} as unknown as CompanyProfile;

beforeEach(() => { vi.resetAllMocks(); });

it('sends fundamentals without long lists or missing values', async () => {
  vi.mocked(getCompanyProfile).mockResolvedValue(profile);
  vi.mocked(compareStocks).mockResolvedValue([profile]);
  const expected = { symbol: 'AAPL', price: 180.123, currency: 'USD', peRatio: 32.5, revenueGrowth: 0 };

  expect((await executeTool('lookup_stock', { symbol: 'aapl' })).result).toEqual(expected);
  expect((await executeTool('compare_stocks', { symbols: ['AAPL', 'MSFT'] })).result).toEqual({ symbols: ['AAPL'], profiles: [expected] });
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
