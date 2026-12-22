import { afterEach, expect, it, vi } from 'vitest';
import { formatEventDate, formatLargeMoney, formatMoney } from './format.js';
import { createLogger } from './logger.js';

afterEach(() => vi.unstubAllEnvs());

it("uses the currency's own decimals unless told otherwise", () => {
  expect(formatMoney(178900, 'KRW')).toBe('₩178,900');
  expect(formatMoney(-0.63)).toBe('-$0.63');
  expect(formatMoney(1201, 'GBp')).toBe('1,201.00p');
  expect(formatMoney(1.2345, 'USD', 4)).toBe('$1.2345');
});

it('writes company totals in their own currency, in pounds for a price in pence', () => {
  expect(formatLargeMoney(4.94e12, 'TWD')).toBe('NT$4.94T');
  expect(formatLargeMoney(-3.1e6, 'GBp')).toBe('-£3.10M');
  expect(formatLargeMoney(null)).toBe('N/A');
});

it('keeps log lines off the screen unless DEBUG is set', () => {
  const print = vi.spyOn(console, 'error').mockImplementation(() => {});
  const log = createLogger({ service: 'sec', operation: 'getCIK' });

  vi.stubEnv('DEBUG', '');
  log.error('Failed');
  expect(print).not.toHaveBeenCalled();

  vi.stubEnv('DEBUG', '1');
  log.error('Failed');
  expect(print).toHaveBeenCalledOnce();
});

it('keeps the day of an ex-dividend date in every time zone', () => {
  vi.stubEnv('TZ', 'America/Los_Angeles');

  expect(formatEventDate(new Date('2027-01-06T00:00:00Z'))).toBe('Jan 6');
});
