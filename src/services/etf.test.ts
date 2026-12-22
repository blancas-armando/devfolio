import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { chart, quoteSummary } = vi.hoisted(() => ({ chart: vi.fn(), quoteSummary: vi.fn() }));
vi.mock('./market/client.js', () => ({
  yahooFinance: { chart, quoteSummary },
  nullIfUnknownSymbol: (error: unknown) => { throw error; },
}));
vi.mock('./market.js', () => ({ getQuotes: async () => [], getPerformanceReturnsBatch: async () => new Map() }));

import { getETFProfile } from './etf.js';

const fund = (stockPosition: number) => ({
  price: { symbol: 'FUND', quoteType: 'ETF', regularMarketPrice: 100, currency: 'USD' },
  topHoldings: { stockPosition, holdings: [] },
  fundPerformance: {
    trailingReturns: { oneMonth: -0.03 },
    riskOverviewStatistics: { riskStatistics: [{ year: '3y', beta: 0.5 }, { year: '5y', beta: 0.99, sharpeRatio: 0.4 }] },
  },
});

describe('fund profile', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-22T20:00:00Z') });
    chart.mockResolvedValue({
      quotes: [
        { date: new Date('2023-12-20T14:30:00Z'), close: 80, adjclose: 50 },
        { date: new Date('2026-11-20T14:30:00Z'), close: 100, adjclose: 80 },
        { date: new Date('2026-12-22T14:30:00Z'), close: 100, adjclose: 100 },
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  it('counts dividends, and gives three years per year', async () => {
    quoteSummary.mockResolvedValue(fund(0.99));
    const profile = await getETFProfile('STOCKS');

    expect(profile!.oneMonthReturn).toBeCloseTo(25); // The price alone says 0%, Yahoo's old month-end -3%
    expect(profile!.threeYearReturn).toBeCloseTo((2 ** (1 / 3) - 1) * 100); // Doubled in three years
    expect(profile!.fiveYearReturn).toBeNull();
    expect(profile!.historicalData.map(({ close }) => close)).toEqual([100, 100]);
    expect(profile!.beta).toBe(0.99);
  });

  it('has no beta for a bond fund, which Yahoo compares with a bond index', async () => {
    quoteSummary.mockResolvedValue(fund(0));
    expect((await getETFProfile('BONDS'))!.beta).toBeNull();
  });
});
