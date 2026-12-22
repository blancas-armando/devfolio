import React from 'react';
import { describe, expect, it } from 'vitest';
import type { IntradayData } from '../../services/market.js';
import type { OptionsChain } from '../../services/options.js';
import { isEvenBox, renderAt } from '../../test/renderAt.js';
import { QuoteListLiveView, SymbolLiveView } from './LiveViews.js';
import { formatBasisPoints } from './MarketBrief.js';
import { OptionsChainView } from './OptionsView.js';

const intraday: IntradayData = {
  symbol: 'AAPL', currency: 'USD', currentPrice: 341.73, change: -0.47, changePercent: -0.14, previousClose: 342.2,
  bars: Array.from({ length: 78 }, (_, i) => ({ time: new Date(Date.UTC(2026, 11, 22, 14, 30 + i * 5)), price: 340 + Math.sin(i / 9), volume: 1 })),
  dayOpen: 341, dayHigh: 343, dayLow: 339, volume: 35_200_000, avgVolume: 5e7, relativeVolume: 0.9, vwap: 341.2,
  marketState: 'REGULAR', fiftyTwoWeekHigh: 360, fiftyTwoWeekLow: 210, marketCap: 5.02e12, peRatio: 41.4,
  performance: { week: 1.2, month: -3.4, threeMonth: 1, sixMonth: 1, ytd: 25.1, year: 30.2 },
};
const move = { price: 1, change: 1, changePercent: 1 };

describe('live mode', () => {
  it('leaves room for the input box in a window of 24 rows', () => {
    const frame = renderAt(80, <SymbolLiveView data={intraday} rows={24} marketContext={{ spy: move, qqq: move, vix: { value: 15, change: 0 } }} />).lastFrame();

    expect(frame).toContain('-$0.47 (-0.14%)');
    // One more row for the update time, five for the input box and one that Ink needs free
    expect(frame.trimEnd().split('\n').length).toBeLessThanOrEqual(24 - 7);
    expect(isEvenBox(frame)).toBe(true);
  });

  it('gives each of several stocks one line', () => {
    const quotes = [{ symbol: 'AAPL', price: 341.73, change: -0.47, changePercent: -0.14, volume: 10 }];
    const lines = renderAt(80, <QuoteListLiveView symbols={['AAPL', 'NOPE']} quotes={quotes} rows={24} />).lastFrame().split('\n');

    expect(lines.filter(line => line.includes('AAPL'))).toHaveLength(1);
    expect(lines.find(line => line.includes('NOPE'))).toContain('No price');
  });

  it('says how many stocks do not fit the window', () => {
    const symbols = Array.from({ length: 30 }, (_, i) => `S${i}`);
    const frame = renderAt(80, <QuoteListLiveView symbols={symbols} quotes={[]} rows={24} />).lastFrame();

    expect(frame).toContain('17 more');
    expect(frame.trimEnd().split('\n').length).toBeLessThanOrEqual(24 - 7);
  });
});

describe('market views', () => {
  it('gives a yield change in basis points', () => {
    expect(formatBasisPoints(0.05)).toBe('+5 bp');
    expect(formatBasisPoints(-0.012)).toBe('-1 bp');
    expect(formatBasisPoints(-0.001)).toBe('0 bp');
  });

  it('lists the dates that have options when the one asked for has none', () => {
    const chain: OptionsChain = { symbol: 'AAPL', underlyingPrice: 341, expirations: ['2026-12-23', '2027-01-15'], expiry: null };
    const frame = renderAt(80, <OptionsChainView chain={chain} />).lastFrame();
    expect(frame).toContain('2026-12-23  2027-01-15');
    expect(isEvenBox(frame)).toBe(true);
  });
});
