import { describe, expect, it } from 'vitest';
import { calculateReturns, monthsBefore, type DailyClose } from './returns.js';

const close = (day: string, price: number): DailyClose => ({ date: new Date(`${day}T14:30:00Z`), close: price });
const now = new Date('2026-12-22T20:00:00Z');

describe('calculateReturns', () => {
  it('starts from the last close on or before each day', () => {
    const closes = [
      close('2025-12-31', 100), close('2026-01-02', 110),
      close('2026-11-20', 80), close('2026-11-23', 160), // the 22nd was a Sunday
      close('2026-12-15', 125), close('2026-12-16', 150),
    ];
    const returns = calculateReturns(closes, 200, now);

    expect(returns.ytd).toBeCloseTo(100);
    expect(returns.oneMonth).toBeCloseTo(150);
    expect(returns.oneWeek).toBeCloseTo(60);
  });

  it('has no return for a time before the stock was listed', () => {
    const returns = calculateReturns([close('2026-06-05', 100), close('2026-12-21', 90)], 90, now);

    expect(returns.threeMonth).toBeCloseTo(-10);
    expect(returns.oneYear).toBeNull();
    expect(returns.tenYear).toBeNull();
  });
});

it('stays inside a shorter month', () => {
  expect(monthsBefore(new Date('2026-03-31T12:00:00Z'), 1).toISOString().slice(0, 10)).toBe('2026-02-28');
});
