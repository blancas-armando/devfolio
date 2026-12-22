// Formatting utilities for consistent number display

export function formatCurrency(value: number, compact = false): string {
  if (compact && Math.abs(value) >= 1_000_000_000) {
    return `$${(value / 1_000_000_000).toFixed(1)}B`;
  }
  if (compact && Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(1)}M`;
  }
  if (compact && Math.abs(value) >= 1_000) {
    return `$${(value / 1_000).toFixed(1)}K`;
  }

  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

// Yahoo prices some markets in hundredths: pence in London, cents in Johannesburg
const SMALL_UNITS: Record<string, string> = { GBp: 'p', GBX: 'p', ZAc: 'c' };

/**
 * A price in its own currency: "$1,201.50", "-$0.63", "NT$950.00", or "1,201.00p" for London.
 * Without digits it has the decimals usual for the currency, none for yen and won.
 */
export function formatMoney(value: number, currency = 'USD', digits?: number): string {
  const unit = SMALL_UNITS[currency];
  const fractionDigits = unit ? digits ?? 2 : digits;
  const decimals = { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits };
  if (unit) return `${value.toLocaleString('en-US', decimals)}${unit}`;
  return value.toLocaleString('en-US', { style: 'currency', currency, ...decimals });
}

/** The currency behind a small unit: company totals are in pounds even when the price is in pence */
export function majorCurrency(currency: string): string {
  if (currency === 'GBp' || currency === 'GBX') return 'GBP';
  return currency === 'ZAc' ? 'ZAR' : currency;
}

/** A company total such as "$1.20T", "NT$494.48B" or "-£3.10M" */
export function formatLargeMoney(value: number | null | undefined, currency = 'USD'): string {
  if (value === null || value === undefined) return 'N/A';
  const sign = value < 0 ? '-' : '';
  return `${sign}${currencySymbol(majorCurrency(currency))}${formatLargeNumber(Math.abs(value))}`;
}

/** The sign to put before a shortened amount such as "NT$3.8T"; nothing for pence */
export function currencySymbol(currency = 'USD'): string {
  return currency in SMALL_UNITS ? '' : formatMoney(0, currency, 0).replace('0', '');
}

export function formatPercent(value: number, showSign = true): string {
  const sign = showSign && value > 0 ? '+' : '';
  return `${sign}${value.toFixed(2)}%`;
}

export function formatNumber(value: number, compact = false): string {
  if (compact && Math.abs(value) >= 1_000_000_000) {
    return `${(value / 1_000_000_000).toFixed(1)}B`;
  }
  if (compact && Math.abs(value) >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(1)}M`;
  }
  if (compact && Math.abs(value) >= 1_000) {
    return `${(value / 1_000).toFixed(1)}K`;
  }

  return new Intl.NumberFormat('en-US').format(value);
}

export function formatVolume(volume: number): string {
  return formatNumber(volume, true);
}

/**
 * The day of an event, such as "Jan 6". Yahoo sends an ex-dividend date as midnight UTC, which in
 * local time is still the day before in America.
 */
export function formatEventDate(date: Date, parts: Intl.DateTimeFormatOptions = {}): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...parts, timeZone: 'UTC' });
}

/** The moment a price is from, in the user's own time: "Dec 22, 2026, 4:00 PM" */
export function formatMoment(date: Date): string {
  return date.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function formatRelativeTime(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
}

export function padLeft(str: string, length: number, char = ' '): string {
  return str.padStart(length, char);
}

export function padRight(str: string, length: number, char = ' '): string {
  return str.padEnd(length, char);
}

export function truncate(str: string, length: number): string {
  if (str.length <= length) return str;
  return str.slice(0, length - 1) + '…';
}

/**
 * Format a large number with K/M/B/T suffix
 */
export function formatLargeNumber(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'N/A';

  const absValue = Math.abs(value);
  const sign = value < 0 ? '-' : '';

  if (absValue >= 1_000_000_000_000) {
    return `${sign}${(absValue / 1_000_000_000_000).toFixed(2)}T`;
  }
  if (absValue >= 1_000_000_000) {
    return `${sign}${(absValue / 1_000_000_000).toFixed(2)}B`;
  }
  if (absValue >= 1_000_000) {
    return `${sign}${(absValue / 1_000_000).toFixed(2)}M`;
  }
  if (absValue >= 1_000) {
    return `${sign}${(absValue / 1_000).toFixed(2)}K`;
  }
  return `${sign}${absValue.toFixed(2)}`;
}

/**
 * Format a ratio (P/E, P/B, etc.) with 2 decimal places
 */
export function formatRatio(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'N/A';
  return value.toFixed(2);
}

/**
 * Format a percentage value (already in percent form)
 */
export function formatPercentValue(value: number | null | undefined, showSign = true): string {
  if (value === null || value === undefined) return 'N/A';
  return formatPercent(value, showSign);
}

/**
 * Format a change with its sign, never as "-0.0%"
 */
export function formatChange(percent: number, digits = 1): string {
  const text = percent.toFixed(digits);
  if (Number(text) === 0) return `${text.replace('-', '')}%`;
  return `${percent > 0 ? '+' : ''}${text}%`;
}

/** What a VIX level says about the market */
export function describeVix(vix: number): string {
  if (vix > 25) return 'high fear';
  return vix > 20 ? 'elevated' : 'calm';
}
