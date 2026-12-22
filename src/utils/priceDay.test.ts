import { expect, it } from 'vitest';
import { describePriceDay } from './priceDay.js';

const newYork = (priceTime: string) => ({ priceTime: new Date(priceTime), timeZone: 'America/New_York' });
const fridayClose = newYork('2026-12-18T21:00:00Z');

it('says today only on the day of the price, by the clock of the exchange', () => {
  expect(describePriceDay(fridayClose, new Date('2026-12-19T03:00:00Z'))).toBe('today'); // Still Friday evening in New York
  expect(describePriceDay(fridayClose, new Date('2026-12-20T15:00:00Z'))).toBe('Fri close');
  expect(describePriceDay(fridayClose, new Date('2026-12-21T13:00:00Z'))).toBe('Fri close'); // Monday before the open
  expect(describePriceDay(newYork('2026-12-24T18:00:00Z'), new Date('2026-12-25T15:00:00Z'))).toBe('Thu close'); // A holiday
});

it('gives the date of an old price, and nothing when the time is unknown', () => {
  expect(describePriceDay(fridayClose, new Date('2026-12-25T15:00:00Z'))).toBe('Dec 18 close');
  expect(describePriceDay({})).toBeUndefined();
});
