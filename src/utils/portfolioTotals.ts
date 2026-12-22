import type { Holding } from '../types/index.js';
import { majorCurrency } from './format.js';

export type CurrencyTotal = {
  currency: string;
  value: number;
  gain: number;
  gainPercent: number;
  /** The latest session; null when every price is an old saved one */
  today: { change: number; percent: number } | null;
};

/** London prices are in pence, but what the shares are worth reads better in pounds */
export function inMajorUnit(amount: number, currency = 'USD'): number {
  return majorCurrency(currency) === currency ? amount : amount / 100;
}

/** The latest session's change against what it was worth at the close before */
export function todaysPercent(value: number, dayChange: number): number {
  const yesterday = value - dayChange;
  return yesterday > 0 ? (dayChange / yesterday) * 100 : 0;
}

/** The day the changes are from: "today", "Fri close", or "last session" when it isn't the same for all */
export function changeDay(holdings: Holding[]): string {
  const [day, ...others] = new Set(holdings.filter(holding => holding.dayChange !== undefined).map(holding => holding.priceDay));
  return day && others.length === 0 ? day : 'last session';
}

/** One total for each currency, because adding dollars to pounds means nothing */
export function totalsByCurrency(holdings: Holding[]): CurrencyTotal[] {
  const priced = holdings.filter(holding => holding.value !== undefined);
  const currencyOf = (holding: Holding): string => majorCurrency(holding.currency ?? 'USD');

  return [...new Set(priced.map(currencyOf))].map(currency => {
    const own = priced.filter(holding => currencyOf(holding) === currency);
    const fresh = own.filter(holding => holding.dayChange !== undefined);
    const sum = (from: Holding[], field: 'value' | 'gain' | 'dayChange'): number =>
      from.reduce((total, holding) => total + inMajorUnit(holding[field] ?? 0, holding.currency), 0);

    const value = sum(own, 'value');
    const gain = sum(own, 'gain');
    const cost = value - gain;
    const change = sum(fresh, 'dayChange');
    return {
      currency,
      value,
      gain,
      gainPercent: cost > 0 ? (gain / cost) * 100 : 0,
      today: fresh.length > 0 ? { change, percent: todaysPercent(sum(fresh, 'value'), change) } : null,
    };
  });
}
