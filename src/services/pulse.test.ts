import { describe, expect, it, vi } from 'vitest';

const ownMoves: Record<string, object> = {};
const { overview, quote, complete, usesOnlyChatGPT } = vi.hoisted(() => ({
  overview: vi.fn(), quote: vi.fn(), complete: vi.fn(), usesOnlyChatGPT: vi.fn(() => false),
}));
vi.mock('./market/client.js', () => ({ MARKET_OUTAGE: 'outage', yahooFinance: { quote } }));
vi.mock('./market.js', () => ({
  getMarketOverview: overview,
  getNewsFeed: async () => [],
  getQuotes: async (symbols: string[]) => symbols.map(symbol => ({ symbol, price: 1, changePercent: 1, ...ownMoves[symbol] })),
}));
vi.mock('../ai/client.js', () => ({ isAIAvailable: () => false, complete }));
vi.mock('../ai/config.js', () => ({ usesOnlyChatGPT }));
vi.mock('../db/portfolio.js', () => ({ getHoldings: () => [{ symbol: 'A' }, { symbol: 'OWNED' }] }));
vi.mock('../db/watchlist.js', () => ({ getWatchlist: () => ['A', 'B', 'C', 'D', 'E'] }));

import { AIProviderError } from '../ai/errors.js';
import { getMarketPulse } from './pulse.js';

const sectors = [2, 1, 0.5, -0.4].map(changePercent => ({ name: `${changePercent}`, symbol: '', changePercent }));

describe('market pulse', () => {
  it('takes the market state from Yahoo, which knows the holidays', async () => {
    overview.mockResolvedValue({ indices: [], sectors, gainers: [], losers: [], vix: null, breadth: {}, asOfDate: new Date() });

    for (const [marketState, status] of [['REGULAR', 'open'], ['PRE', 'pre-market'], ['POSTPOST', 'closed'], ['CLOSED', 'closed']]) {
      quote.mockResolvedValue([{ symbol: 'SPY', marketState }]);
      expect((await getMarketPulse()).marketStatus).toBe(status);
    }
  });

  it('keeps gains off the falling sectors, and shows the whole watchlist', async () => {
    const pulse = await getMarketPulse();
    expect(pulse.bottomSectors.map(sector => sector.changePercent)).toEqual([-0.4]);
    expect(pulse.watchlistSnapshot).toHaveLength(5);
  });

  it('alerts on the stocks the user watches or owns, not on other large companies', async () => {
    overview.mockResolvedValue({
      indices: [], sectors: [], gainers: [{ symbol: 'BIG', name: 'Big Inc.', price: 1, changePercent: 9 }], losers: [], vix: null, breadth: {}, asOfDate: new Date(),
    });
    Object.assign(ownMoves, {
      A: { changePercent: -7 },
      B: { changePercent: -20, cachedAt: new Date() }, // Saved before an outage
      OWNED: { changePercent: 8 },
    });

    const pulse = await getMarketPulse();
    expect(pulse.alerts.map(alert => alert.title)).toEqual(['A -7.0%', 'OWNED +8.0%']);
    expect(pulse.topMovers.map(mover => mover.symbol)).toEqual(['BIG']);
    expect(pulse.watchlistSnapshot.map(item => item.symbol)).not.toContain('OWNED');
  });

  it('says why there is no AI text only to someone who chose ChatGPT', async () => {
    expect((await getMarketPulse()).aiError).toBeUndefined();

    usesOnlyChatGPT.mockReturnValue(true);
    complete.mockRejectedValue(new AIProviderError('Your sign-in ended.'));
    expect((await getMarketPulse()).aiError).toBe('Your sign-in ended.');
  });
});
