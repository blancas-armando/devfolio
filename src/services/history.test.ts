import { expect, it } from 'vitest';
import { getGrowthRate } from './history.js';

it('measures growth by date when a quarter is missing', () => {
  const quarters = [
    { year: 2026, quarter: 3, value: 121 },
    { year: 2025, quarter: 3, value: null },
    { year: 2024, quarter: 3, value: 100 },
  ];

  expect(getGrowthRate(quarters)).toBeCloseTo(10);
});

it('gives no growth rate for a single value or a loss', () => {
  expect(getGrowthRate([{ year: 2026, value: 5 }])).toBeNull();
  expect(getGrowthRate([{ year: 2026, value: 5 }, { year: 2025, value: -5 }])).toBeNull();
});
