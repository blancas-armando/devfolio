import { expect, it } from 'vitest';
import { analyzeBeatsAndMisses, findYearAgoQuarter, mergeQuarters } from './earnings.js';

const eps = (quarter: string, epsActual: number | undefined, epsEstimate: number) => ({ quarter: new Date(quarter), epsActual, epsEstimate });
const statement = (endDate: string, totalRevenue: number) => ({ endDate: new Date(endDate), data: { totalRevenue } });

it('includes a quarter that has earnings per share but no statement yet', () => {
  const quarters = mergeQuarters(
    [statement('2026-06-30', 20), statement('2026-03-31', 10)],
    [eps('2026-03-31', 0.44, 0.42), eps('2026-06-30', 0.5, 0.4), eps('2026-09-30', 0.42, 0.44)]
  );

  expect(quarters.map(q => [q.quarter, q.revenue.actual, q.eps.comment])).toEqual([
    ['Sep 2026', null, 'Miss'],
    ['Jun 2026', 20, 'Beat'],
    ['Mar 2026', 10, 'Beat'],
  ]);
  const record = analyzeBeatsAndMisses(quarters);
  expect(record.beatRate).toBeCloseTo(66.67);
  expect(record.consecutiveBeats).toBe(0);
});

it("leaves out a quarter whose earnings per share aren't known yet", () => {
  const quarters = mergeQuarters([], [eps('2026-06-30', 0.5, 0.4), eps('2026-09-30', undefined, 0.44)]);

  expect(quarters.map(q => q.quarter)).toEqual(['Jun 2026']);
});

it('has no track record without earnings per share', () => {
  const record = analyzeBeatsAndMisses(mergeQuarters([statement('2026-06-30', 20)], []));

  expect(record).toEqual({ beatRate: null, consecutiveBeats: null });
});

it('finds the year-ago quarter by its date, also when a quarter is missing', () => {
  const newestFirst = ['2026-09-30', '2026-06-30', '2025-12-31', '2025-09-30'].map(date => statement(date, 1));

  expect(findYearAgoQuarter(mergeQuarters(newestFirst, []))?.quarter).toBe('Sep 2025');
  expect(findYearAgoQuarter(mergeQuarters(newestFirst.slice(0, 3), []))).toBeNull();
});
