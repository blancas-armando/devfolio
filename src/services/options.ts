/**
 * Options Data Service
 * Fetches options chains and calculates Greeks using Yahoo Finance
 */

import { nullIfUnknownSymbol, yahooFinance } from './market/client.js';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export type OptionsContract = {
  contractSymbol: string;
  strike: number;
  expiry: string;
  type: 'call' | 'put';
  /** Null when nobody is quoting the contract, such as before the market opens */
  bid: number | null;
  ask: number | null;
  volume: number;
  openInterest: number;
  inTheMoney: boolean;
  /** These come from the bid and ask, so they are null without one or after expiry */
  impliedVolatility: number | null;
  greeks: Greeks | null;
};

export type OptionsExpiry = {
  date: string;
  daysToExpiry: number;
  calls: OptionsContract[];
  puts: OptionsContract[];
};

export type OptionsChain = {
  symbol: string;
  underlyingPrice: number;
  /** Every date that has options, soonest first */
  expirations: string[];
  /** The requested date, or the soonest; null when the requested date has no options */
  expiry: OptionsExpiry | null;
};

/** Volumes and volatility are for the nearest expiry only */
export type OptionsOverview = {
  symbol: string;
  underlyingPrice: number;
  nearestExpiry: string;
  totalCallVolume: number;
  totalPutVolume: number;
  putCallRatio: number | null;
  /** Percent, averaged over the strikes closest to the stock price */
  avgImpliedVolatility: number | null;
  unusualActivity: UnusualActivity[];
};

export type UnusualActivity = {
  contractSymbol: string;
  type: 'call' | 'put';
  strike: number;
  expiry: string;
  volume: number;
  openInterest: number;
  volumeOIRatio: number;
};

// ═══════════════════════════════════════════════════════════════════════════
// Greeks Calculation (Black-Scholes)
// ═══════════════════════════════════════════════════════════════════════════

function normalCDF(x: number): number {
  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const sign = x < 0 ? -1 : 1;
  x = Math.abs(x) / Math.sqrt(2);

  const t = 1.0 / (1.0 + p * x);
  const y = 1.0 - (((((a5 * t + a4) * t) + a3) * t + a2) * t + a1) * t * Math.exp(-x * x);

  return 0.5 * (1.0 + sign * y);
}

function normalPDF(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

type Greeks = {
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
};

type OptionTerms = {
  type: 'call' | 'put';
  stockPrice: number;
  strike: number;
  /** In years, and more than zero */
  timeToExpiry: number;
};

const RISK_FREE_RATE = 0.04; // Approximate current rate

function blackScholes({ type, stockPrice, strike, timeToExpiry }: OptionTerms, volatility: number): Greeks & { price: number } {
  const sqrtT = Math.sqrt(timeToExpiry);
  const d1 = (Math.log(stockPrice / strike) + (RISK_FREE_RATE + volatility ** 2 / 2) * timeToExpiry) / (volatility * sqrtT);
  const d2 = d1 - volatility * sqrtT;
  const sign = type === 'call' ? 1 : -1;
  const discountedStrike = strike * Math.exp(-RISK_FREE_RATE * timeToExpiry);
  const strikeOdds = normalCDF(sign * d2);

  return {
    price: sign * (stockPrice * normalCDF(sign * d1) - discountedStrike * strikeOdds),
    delta: sign * normalCDF(sign * d1),
    gamma: normalPDF(d1) / (stockPrice * volatility * sqrtT),
    // Per day
    theta: (-stockPrice * normalPDF(d1) * volatility / (2 * sqrtT) - sign * RISK_FREE_RATE * discountedStrike * strikeOdds) / 365,
    // Per point of volatility
    vega: stockPrice * sqrtT * normalPDF(d1) / 100,
  };
}

const LOWEST_VOLATILITY = 0.01;
const HIGHEST_VOLATILITY = 5;

/**
 * The volatility that explains an option's price, or null when none does.
 * Yahoo's own figure counts whole days, which makes it several times too low close to expiry.
 */
export function impliedVolatility(terms: OptionTerms, price: number): number | null {
  if (terms.timeToExpiry <= 0) return null;

  let low = LOWEST_VOLATILITY;
  let high = HIGHEST_VOLATILITY;
  if (price <= blackScholes(terms, low).price || price >= blackScholes(terms, high).price) return null;

  while (high - low > 0.0001) {
    const middle = (low + high) / 2;
    if (blackScholes(terms, middle).price < price) low = middle;
    else high = middle;
  }
  return high;
}

// ═══════════════════════════════════════════════════════════════════════════
// Dates
// ═══════════════════════════════════════════════════════════════════════════

const DAY_MS = 24 * 60 * 60 * 1000;

const toDay = (date: Date): string => date.toISOString().slice(0, 10);

/** Years from now until options stop trading at 4 PM in New York on a day such as "2026-12-22" */
export function yearsToExpiry(day: string, now = new Date()): number {
  const fourPmUtc = new Date(`${day}T16:00:00Z`);
  const hourInNewYork = Number(
    fourPmUtc.toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' })
  );
  const close = fourPmUtc.getTime() + (16 - hourInNewYork) * 60 * 60 * 1000;
  return (close - now.getTime()) / (365 * DAY_MS);
}

function daysToExpiry(day: string): number {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
  return (Date.parse(day) - Date.parse(today)) / DAY_MS;
}

// ═══════════════════════════════════════════════════════════════════════════
// Options Chain Fetching
// ═══════════════════════════════════════════════════════════════════════════

const fetchOptions = (symbol: string, date?: string) =>
  yahooFinance.options(symbol, date ? { date: new Date(date) } : undefined);

type YahooExpiry = Awaited<ReturnType<typeof fetchOptions>>['options'][number];
type YahooContract = YahooExpiry['calls'][number];

function toContract(contract: YahooContract, type: 'call' | 'put', expiry: string, stockPrice: number): OptionsContract {
  const ask = contract.ask || null;
  const bid = ask === null ? null : contract.bid ?? 0;
  const terms = { type, stockPrice, strike: contract.strike, timeToExpiry: yearsToExpiry(expiry) };
  const volatility = ask === null || bid === null ? null : impliedVolatility(terms, (bid + ask) / 2);

  return {
    contractSymbol: contract.contractSymbol,
    strike: contract.strike,
    expiry,
    type,
    bid,
    ask,
    volume: contract.volume ?? 0,
    openInterest: contract.openInterest ?? 0,
    inTheMoney: contract.inTheMoney,
    impliedVolatility: volatility,
    greeks: volatility === null ? null : blackScholes(terms, volatility),
  };
}

function toExpiry(data: YahooExpiry, stockPrice: number): OptionsExpiry {
  const date = toDay(data.expirationDate);
  return {
    date,
    daysToExpiry: daysToExpiry(date),
    calls: data.calls.map(contract => toContract(contract, 'call', date, stockPrice)),
    puts: data.puts.map(contract => toContract(contract, 'put', date, stockPrice)),
  };
}

/** Null when the symbol is unknown or has no options at all */
export async function getOptionsChain(symbol: string, date?: string): Promise<OptionsChain | null> {
  try {
    const nearest = await fetchOptions(symbol);
    const underlyingPrice = nearest.quote.regularMarketPrice;
    if (!underlyingPrice || nearest.options.length === 0) return null;

    const expirations = nearest.expirationDates.map(toDay);
    const chain = { symbol: symbol.toUpperCase(), underlyingPrice, expirations };
    if (date && !expirations.includes(date)) return { ...chain, expiry: null };

    const { options } = date ? await fetchOptions(symbol, date) : nearest;
    return { ...chain, expiry: toExpiry(options[0], underlyingPrice) };
  } catch (error) {
    return nullIfUnknownSymbol(error);
  }
}

/** The contracts closest to the stock price, in strike order */
export function nearPrice(contracts: OptionsContract[], stockPrice: number, count: number): OptionsContract[] {
  return [...contracts]
    .sort((a, b) => Math.abs(a.strike - stockPrice) - Math.abs(b.strike - stockPrice))
    .slice(0, count)
    .sort((a, b) => a.strike - b.strike);
}

// ═══════════════════════════════════════════════════════════════════════════
// Options Overview
// ═══════════════════════════════════════════════════════════════════════════

const STRIKES_FOR_VOLATILITY = 3;

const totalVolume = (contracts: OptionsContract[]): number =>
  contracts.reduce((total, contract) => total + contract.volume, 0);

/**
 * Strikes far from the price have a much higher volatility, which would swamp the average.
 * Contracts in the money trade less, so their quotes say less about it.
 */
function averageVolatility({ calls, puts }: OptionsExpiry, stockPrice: number): number | null {
  const volatilities = [calls, puts]
    .map(contracts => contracts.filter(contract => !contract.inTheMoney))
    .flatMap(contracts => nearPrice(contracts, stockPrice, STRIKES_FOR_VOLATILITY))
    .flatMap(contract => contract.impliedVolatility ?? []);
  if (volatilities.length === 0) return null;
  return volatilities.reduce((total, volatility) => total + volatility, 0) / volatilities.length * 100;
}

export async function getOptionsOverview(symbol: string): Promise<OptionsOverview | null> {
  const chain = await getOptionsChain(symbol);
  if (!chain?.expiry) return null;

  const { expiry, underlyingPrice } = chain;
  const totalCallVolume = totalVolume(expiry.calls);
  const totalPutVolume = totalVolume(expiry.puts);

  const unusualActivity = [...expiry.calls, ...expiry.puts]
    .filter(({ volume, openInterest }) => volume > 1000 && openInterest > 0 && volume / openInterest > 2)
    .sort((a, b) => b.volume - a.volume)
    .slice(0, 5)
    .map(({ contractSymbol, type, strike, volume, openInterest }) => ({
      contractSymbol, type, strike, expiry: expiry.date, volume, openInterest, volumeOIRatio: volume / openInterest,
    }));

  return {
    symbol: chain.symbol,
    underlyingPrice,
    nearestExpiry: expiry.date,
    totalCallVolume,
    totalPutVolume,
    putCallRatio: totalCallVolume > 0 ? totalPutVolume / totalCallVolume : null,
    avgImpliedVolatility: averageVolatility(expiry, underlyingPrice),
    unusualActivity,
  };
}
