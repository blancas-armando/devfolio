import type { Quote } from '../types/index.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The day a price is from, on its own exchange: "today", "Fri close", or "Dec 12 close" when that
 * was a week ago or more. Undefined when Yahoo doesn't say when the price is from.
 */
export function describePriceDay({ priceTime, timeZone }: Pick<Quote, 'priceTime' | 'timeZone'>, now = new Date()): string | undefined {
  if (!priceTime || !timeZone) return undefined;

  const dayOf = (date: Date): string => date.toLocaleDateString('en-CA', { timeZone });
  const daysAgo = (Date.parse(dayOf(now)) - Date.parse(dayOf(priceTime))) / DAY_MS;
  if (daysAgo === 0) return 'today';

  const parts: Intl.DateTimeFormatOptions = daysAgo < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' };
  return `${priceTime.toLocaleDateString('en-US', { ...parts, timeZone })} close`;
}
