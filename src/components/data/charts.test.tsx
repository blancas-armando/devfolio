import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderAt } from '../../test/renderAt.js';
import { ASCIIChart } from './ASCIIChart.js';
import { samplePoints } from './samplePoints.js';

const DAY = 24 * 60 * 60 * 1000;

function dailyPrices(prices: number[]): { date: Date; value: number }[] {
  return prices.map((value, i) => ({ date: new Date(Date.UTC(2026, 8, 1, 12) + i * DAY), value }));
}

function axisLabels(frame: string): string[] {
  return frame.split('\n').filter(line => /[┤┼]/.test(line)).map(line => line.split(/[┤┼]/)[0].trim());
}

describe('samplePoints', () => {
  it.each([55, 64, 90, 252])('keeps the first and newest of %i points', (length) => {
    const sampled = samplePoints(Array.from({ length }, (_, i) => i), 54);
    expect(sampled).toHaveLength(54);
    expect(sampled[0]).toBe(0);
    expect(sampled.at(-1)).toBe(length - 1);
  });
});

describe('ASCIIChart', () => {
  it('shows a jump on the newest day', () => {
    const chart = <ASCIIChart data={dailyPrices([...Array<number>(99).fill(100), 200])} width={60} />;
    const { lastFrame } = renderAt(80, chart);
    expect(lastFrame().split('\n')[0]).toMatch(/\$200 ┤ +╭$/);
  });

  it('shows times for a single day', () => {
    const data = [100, 101, 102].map((value, i) => ({ date: new Date(2026, 11, 22, 9 + i, 30), value }));
    expect(renderAt(80, <ASCIIChart data={data} />).lastFrame()).toMatch(/9:30 AM +11:30 AM/);
  });

  it('gives a cheap stock a different label on every line', () => {
    const { lastFrame } = renderAt(80, <ASCIIChart data={dailyPrices([1.4, 1.9, 2.1, 1.6])} />);
    const labels = axisLabels(lastFrame());
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('shows prices in their own currency and stays inside its width', () => {
    const prices = Array.from({ length: 300 }, (_, i) => 1100 + i);
    const { lastFrame } = renderAt(80, <ASCIIChart data={dailyPrices(prices)} width={60} currency="GBp" />);
    expect(axisLabels(lastFrame())[0]).toBe('1,399p');
    expect(Math.max(...lastFrame().split('\n').map(line => line.length))).toBeLessThanOrEqual(60);
  });
});
