import React from 'react';
import { describe, expect, it } from 'vitest';
import type { Portfolio } from '../../types/index.js';
import { isEvenBox, renderAt } from '../../test/renderAt.js';
import { PortfolioView } from './PortfolioView.js';

const EMPTY: Portfolio = { holdings: [], totalValue: 0, totalCost: 0, totalGain: 0, totalGainPercent: 0 };

describe('PortfolioView', () => {
  it('names its columns and shows gains for today and in total', () => {
    const portfolio: Portfolio = {
      holdings: [
        { symbol: 'AAPL', shares: 10, costBasis: 150, currentPrice: 198, value: 1980, gain: 480, gainPercent: 32, dayChange: -20 },
        { symbol: 'BRK-A', shares: 0.12345678, costBasis: 1, currentPrice: 750000, value: 92592.59, gain: 1, gainPercent: 1234.5 },
        { symbol: '005930.KS', shares: 1000, costBasis: 1 },
      ],
      totalValue: 94572.59, totalCost: 1500, totalGain: 480, totalGainPercent: 32,
    };
    const frame = renderAt(80, <PortfolioView portfolio={portfolio} />).lastFrame().trim();
    expect(frame).toMatch(/Symbol +Shares +Price +Value +Today +Total/);
    expect(frame).toMatch(/AAPL +10 +\$198\.00 +\$1,980\.00 +▼ -1\.00% +▲ \+32\.00%/);
    expect(frame).toMatch(/Today: +▼ -\$20\.00 \(-1\.00%\)/);
    expect(frame).toMatch(/BRK-A.*N\/A/);
    expect(frame).toMatch(/005930\.KS +1,000 +price unavailable/);
    expect(isEvenBox(frame)).toBe(true);
  });

  it('never adds different currencies together', () => {
    const portfolio: Portfolio = {
      ...EMPTY,
      holdings: [
        { symbol: 'AAPL', shares: 10, costBasis: 150, currentPrice: 198, value: 1980, gain: 480, gainPercent: 32, dayChange: -20, currency: 'USD' },
        { symbol: 'HSBA.L', shares: 100, costBasis: 1000, currentPrice: 1201, value: 120100, gain: 20100, gainPercent: 20.1, currency: 'GBp' },
        { symbol: 'VOD.L', shares: 1, costBasis: 1, currentPrice: 2, value: 2, gain: 1, gainPercent: 100, currency: 'GBP' },
      ],
    };
    const frame = renderAt(80, <PortfolioView portfolio={portfolio} />).lastFrame().trim();
    expect(frame).toMatch(/HSBA\.L +100 +1,201\.00p +£1,201\.00/);
    expect(frame).toMatch(/USD +\$1,980\.00 +▼ -1\.00% +▲ \+32\.00%/);
    expect(frame).toMatch(/GBP +£1,203\.00 +N\/A +▲ \+20\.18%/);
    expect(frame).not.toContain('Total Value');
    expect(isEvenBox(frame)).toBe(true);
  });

  it('tells how to add shares when it is empty', () => {
    const frame = renderAt(80, <PortfolioView portfolio={EMPTY} />).lastFrame();
    expect(frame).toContain('add 5 shares of MSFT at $420');
    expect(frame).toContain('bought 10 AAPL at 150');
    expect(frame).toContain('works without AI');
  });
});
