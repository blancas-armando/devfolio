/**
 * Price returns, always measured from the last close on or before the start day
 */

export type DailyClose = { date: Date; close: number };

export type PeriodReturns = {
  oneWeek: number | null;
  oneMonth: number | null;
  threeMonth: number | null;
  sixMonth: number | null;
  ytd: number | null;
  oneYear: number | null;
  threeYear: number | null;
  fiveYear: number | null;
  tenYear: number | null;
};

const toDay = (date: Date): string => date.toISOString().slice(0, 10);

/** The same day some months earlier, or that month's last day when it is shorter */
export function monthsBefore(date: Date, months: number): Date {
  const result = new Date(date);
  result.setUTCMonth(result.getUTCMonth() - months);
  if (result.getUTCDate() !== date.getUTCDate()) result.setUTCDate(0);
  return result;
}

/** Percent change since a day, or null when the prices don't reach back that far */
export function returnSince(closes: DailyClose[], start: Date, price: number): number | null {
  const base = closes.filter(({ date }) => toDay(date) <= toDay(start)).at(-1);
  return base && base.close > 0 ? (price / base.close - 1) * 100 : null;
}

/** Needs daily closes, oldest first; weekly bars would start on the wrong day */
export function calculateReturns(closes: DailyClose[], price: number, now = new Date()): PeriodReturns {
  const monthsAgo = (months: number): number | null => returnSince(closes, monthsBefore(now, months), price);

  return {
    oneWeek: returnSince(closes, new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000), price),
    oneMonth: monthsAgo(1),
    threeMonth: monthsAgo(3),
    sixMonth: monthsAgo(6),
    ytd: returnSince(closes, new Date(Date.UTC(now.getUTCFullYear() - 1, 11, 31)), price),
    oneYear: monthsAgo(12),
    threeYear: monthsAgo(36),
    fiveYear: monthsAgo(60),
    tenYear: monthsAgo(120),
  };
}
