import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchOptions } = vi.hoisted(() => ({ fetchOptions: vi.fn() }));
vi.mock('./market/client.js', () => ({
  yahooFinance: { options: fetchOptions },
  nullIfUnknownSymbol: (error: unknown) => { throw error; },
}));

import { getOptionsChain, getOptionsOverview, impliedVolatility, yearsToExpiry } from './options.js';

const HOURS_PER_YEAR = 365 * 24;

function contract(strike: number, bid: number, ask: number, volume = 10) {
  return { contractSymbol: `X${strike}`, strike, bid, ask, volume, openInterest: 100, inTheMoney: false, impliedVolatility: 0.03 };
}

function yahooOptions(calls: ReturnType<typeof contract>[], puts = calls) {
  return {
    quote: { regularMarketPrice: 100 },
    expirationDates: [new Date('2026-12-22'), new Date('2027-01-15')],
    options: [{ expirationDate: new Date('2026-12-22'), calls, puts }],
  };
}

describe('options', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-22T20:00:00Z') }); // 3 PM in New York
    fetchOptions.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('counts the time to 4 PM in New York in winter and in summer', () => {
    expect(yearsToExpiry('2026-12-22', new Date('2026-12-22T20:00:00Z')) * HOURS_PER_YEAR).toBeCloseTo(1);
    expect(yearsToExpiry('2026-07-22', new Date('2026-07-22T19:00:00Z')) * HOURS_PER_YEAR).toBeCloseTo(1);
  });

  it('finds the volatility behind a textbook price', () => {
    // Hull: S 100, K 100, one year, 20% volatility and a 4% rate give a call price of 9.925
    expect(impliedVolatility({ type: 'call', stockPrice: 100, strike: 100, timeToExpiry: 1 }, 9.925)).toBeCloseTo(0.2, 3);
  });

  it('gives real Greeks on expiry day, and none without a quote or after the close', async () => {
    fetchOptions.mockResolvedValue(yahooOptions([contract(100, 0.4, 0.44), contract(101, 0, 0)]));

    const [atPrice, unquoted] = (await getOptionsChain('x'))!.expiry!.calls;
    expect(atPrice.greeks!.delta).toBeCloseTo(0.5, 1);
    expect(atPrice.impliedVolatility).toBeGreaterThan(0.5); // Yahoo says 0.03
    expect(unquoted).toMatchObject({ bid: null, ask: null, impliedVolatility: null, greeks: null });

    vi.setSystemTime(new Date('2026-12-22T21:00:00Z'));
    expect((await getOptionsChain('x'))!.expiry!.calls[0].greeks).toBeNull();
  });

  it('returns the dates that exist when asked for one that does not', async () => {
    fetchOptions.mockResolvedValue(yahooOptions([]));

    expect(await getOptionsChain('x', '2026-12-30')).toMatchObject({
      expiry: null,
      expirations: ['2026-12-22', '2027-01-15'],
    });
    expect(fetchOptions).toHaveBeenCalledTimes(1);
  });

  it('averages volatility near the stock price only', async () => {
    const near = [100, 101, 102].map(strike => contract(strike, 0.4, 0.44));
    fetchOptions.mockResolvedValue(yahooOptions(near, []));
    const withoutFarStrike = (await getOptionsOverview('x'))!.avgImpliedVolatility;
    fetchOptions.mockResolvedValue(yahooOptions([...near, contract(150, 0.4, 0.44)], []));

    expect(withoutFarStrike).toBeGreaterThan(0);
    expect((await getOptionsOverview('x'))!.avgImpliedVolatility).toBe(withoutFarStrike);
  });

  it('has no put to call ratio when no calls traded', async () => {
    fetchOptions.mockResolvedValue(yahooOptions([contract(100, 1, 1.1, 0)]));
    expect((await getOptionsOverview('x'))!.putCallRatio).toBeNull();
  });
});
