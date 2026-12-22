import React from 'react';
import { describe, expect, it } from 'vitest';
import type { ETFProfile } from '../../types/index.js';
import { isEvenBox, renderAt } from '../../test/renderAt.js';
import { ETFComparisonView } from './ETFComparison.js';
import { ETFProfileView } from './ETFProfile.js';

const fund = (changes: Partial<ETFProfile>): ETFProfile => ({
  symbol: 'VTI', name: 'Vanguard Total Stock Market Index Fund', family: 'Vanguard', category: 'Large Blend',
  inceptionDate: null, asOfDate: new Date(), price: 727.19, currency: 'USD', change: -0.47, changePercent: -0.06,
  yield: 1.1, expenseRatio: 0.03, totalAssets: 1.2e12, holdingsCount: null,
  topHoldings: [{ symbol: '005930.KS', name: 'Samsung', weight: 21.4, changePercent: -1.2 }],
  stockPosition: 99.5, bondPosition: null, cashPosition: 0.5, sectorWeights: { 'Communication Services': 9.9 },
  oneMonthReturn: 5.76, threeMonthReturn: -5.67, sixMonthReturn: -1.75, ytdReturn: 7.82, oneYearReturn: 7.36,
  threeYearReturn: 16.73, fiveYearReturn: null, beta: 1, sharpeRatio: 0.47, historicalPrices: [],
  historicalData: Array.from({ length: 63 }, (_, i) => ({ date: new Date(Date.UTC(2026, 9, 1 + i)), close: 700 + i })),
  ...changes,
});

describe('fund views', () => {
  it('shows the price in the title, labelled returns and an even box', () => {
    const frame = renderAt(80, <ETFProfileView etf={fund({})} />).lastFrame();

    expect(frame).toContain('VTI  $727.19  -0.06%');
    expect(frame).toContain('-$0.47');
    expect(frame).toContain('dividends included');
    expect(frame).toContain('3 Years, a year');
    expect(frame).toMatch(/005930\.KS\s+21\.4%/);
    expect(isEvenBox(frame)).toBe(true);
  });

  it('stars every fund that shares the best value', () => {
    const funds = [fund({ symbol: 'VTI' }), fund({ symbol: 'ITOT' }), fund({ symbol: 'SPY', expenseRatio: 0.09 })];
    const frame = renderAt(80, <ETFComparisonView etfs={funds} />).lastFrame();
    const expenses = frame.split('\n').find(line => line.includes('Expense Ratio'));

    expect(expenses).toMatch(/0\.03% ★\s+0\.03% ★\s+0\.09%\s+│/);
    expect(isEvenBox(frame)).toBe(true);
  });
});
