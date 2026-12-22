import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CompanyProfile } from '../../services/market.js';
import { stripAnsi } from '../ui.js';
import { displayStockComparison } from './stock.js';

afterEach(() => vi.restoreAllMocks());

describe('displayStockComparison', () => {
  it('shows percentages as they come, not 100 times bigger', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const missing = {
      high52w: null, low52w: null, marketCap: null, peRatio: null, forwardPE: null, pegRatio: null, priceToSales: null, evToEbitda: null,
      revenue: null, revenueGrowth: null, operatingMargin: null, profitMargin: null, eps: null, totalCash: null, totalDebt: null,
      debtToEquity: null, currentRatio: null, dividendYield: null, payoutRatio: null, threeMonthReturn: null, ytdReturn: null, beta: null,
      capitalExpenditures: null, epsGrowth: null, evToRevenue: null, freeCashFlow: null, operatingCashFlow: null, priceToBook: null, targetPrice: null, recommendationKey: null, numberOfAnalysts: null,
    };
    const profile = {
      ...missing, symbol: 'AAPL', name: 'Apple', sector: 'Technology', price: 180, change: 1, changePercent: 1, grossMargin: 47.9, asOfDate: new Date(),
    } as CompanyProfile;
    displayStockComparison([profile, { ...profile, symbol: 'MSFT' }]);
    const output = stripAnsi(log.mock.calls.flat().join('\n'));
    expect(output).toContain('47.9%');
    expect(output).not.toContain('4790');
  });
});
