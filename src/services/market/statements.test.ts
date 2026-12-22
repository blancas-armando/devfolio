import { expect, it } from 'vitest';
import { getOperatingIncome, getRevenue, isRevenueHidden } from './statements.js';

const row = (data: Record<string, number>) => ({ endDate: new Date('2025-12-31'), data });

it('takes the total revenue of Delta, not the part Yahoo calls operating revenue', () => {
  expect(getRevenue(row({ operatingRevenue: 57, costOfRevenue: 54, grossProfit: 18, operatingIncome: 5 }))).toBe(72);
});

it('keeps the revenue of a company without costs of revenue', () => {
  expect(getRevenue(row({ operatingRevenue: 2.4, operatingIncome: 1.5 }))).toBe(2.4);
});

it("doesn't show Berkshire's revenue, which Yahoo has as 411B when it was 371B", () => {
  const berkshire = row({ operatingRevenue: 410.5, netIncome: 67 });

  expect(getRevenue(berkshire)).toBeNull();
  expect(isRevenueHidden([berkshire])).toBe(true);
  expect(isRevenueHidden([row({ netIncome: -3 })])).toBe(false); // No revenue yet, so nothing to explain
});

it("includes Intel's special charges in its operating income, or says they are missing", () => {
  expect(getOperatingIncome(row({ operatingIncome: -4.71, totalOperatingIncomeAsReported: -11.68 }))).toEqual({ amount: -11.68, isAdjusted: false });
  expect(getOperatingIncome(row({ operatingIncome: 48 }))).toEqual({ amount: 48, isAdjusted: true });
});
