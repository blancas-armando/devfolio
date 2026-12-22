import { htmlToText } from '../utils/html.js';
import {
  getCached,
  getRateLimitStatus,
  getRefreshMultiplier,
  MARKET_OUTAGE,
  nullIfUnknownSymbol,
  setCache,
  shouldThrottle,
  trackedApiCall,
  yahooFinance,
} from './market/client.js';
import { getQuoteSummary } from './market/quoteSummary.js';
import { Readability } from '@mozilla/readability';
import { JSDOM } from 'jsdom';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { Quote } from '../types/index.js';
import { getTrailingResults } from './market/statements.js';
import { majorCurrency } from '../utils/format.js';
import { describePriceDay } from '../utils/priceDay.js';
import { calculateReturns, type DailyClose } from '../utils/returns.js';
import { CACHE_TTL, HISTORICAL_DAYS } from '../constants/index.js';
import { cacheQuote, cacheQuotes, getCachedQuote, getCachedQuotes } from '../db/quoteCache.js';

// Re-export rate limit utilities for use by other modules
export { getRefreshMultiplier, getRateLimitStatus, shouldThrottle };

// ═══════════════════════════════════════════════════════════════════════════
// Company Profile Types
// ═══════════════════════════════════════════════════════════════════════════

export interface CompanyProfile {
  // Identity
  symbol: string;
  name: string;
  description: string;
  sector: string;
  industry: string;
  /** Yahoo's name for the industry in addresses, such as beverages-non-alcoholic */
  industryKey: string | null;
  website: string;
  employees: number | null;

  // Price Data
  price: number;
  /** Currency of the price; GBp means pence */
  currency: string;
  /** Currency of revenue, cash flow and the balance sheet */
  financialCurrency: string;
  change: number;
  changePercent: number;
  high52w: number | null;
  low52w: number | null;
  avgVolume: number | null;

  // Market Data
  marketCap: number | null;
  enterpriseValue: number | null;
  sharesOutstanding: number | null;
  floatShares: number | null;
  beta: number | null;

  // Financials
  revenue: number | null;
  /** The latest quarter against the same quarter a year earlier */
  revenueGrowth: number | null;
  grossProfit: number | null;
  grossMargin: number | null;
  operatingMargin: number | null;
  /** The operating margin leaves out special charges, as the reported figure is missing */
  isOperatingMarginAdjusted?: boolean;
  profitMargin: number | null;
  returnOnEquity: number | null;
  ebitda: number | null;
  netIncome: number | null;
  eps: number | null;
  epsGrowth: number | null;
  freeCashFlow: number | null;
  operatingCashFlow: number | null;
  capitalExpenditures: number | null;

  // Balance Sheet
  totalCash: number | null;
  totalDebt: number | null;
  debtToEquity: number | null;
  currentRatio: number | null;
  bookValue: number | null;

  // Valuation
  peRatio: number | null;
  forwardPE: number | null;
  pegRatio: number | null;
  priceToSales: number | null;
  priceToBook: number | null;
  evToRevenue: number | null;
  evToEbitda: number | null;

  // Dividends
  dividendYield: number | null;
  dividendRate: number | null;
  payoutRatio: number | null;
  exDividendDate: string | null;

  // Analyst Data
  targetPrice: number | null;
  targetHigh: number | null;
  targetLow: number | null;
  recommendationKey: string | null;
  numberOfAnalysts: number | null;

  // Performance & Chart Data
  /** When the price is from */
  asOfDate: Date | null;
  oneMonthReturn: number | null;
  threeMonthReturn: number | null;
  sixMonthReturn: number | null;
  ytdReturn: number | null;
  oneYearReturn: number | null;
  threeYearReturn: number | null;
  fiveYearReturn: number | null;
  tenYearReturn: number | null;
  historicalPrices: number[];
  historicalData: Array<{ date: Date; close: number }>;
}

// ═══════════════════════════════════════════════════════════════════════════
// Quote Functions
// ═══════════════════════════════════════════════════════════════════════════

// Live mode flag - when true, bypass quote cache entirely
let liveModeEnabled = false;

export function setLiveMode(enabled: boolean): void {
  liveModeEnabled = enabled;
}

export function isLiveModeEnabled(): boolean {
  return liveModeEnabled;
}

export interface GetQuoteOptions {
  /** Skip cache and fetch fresh data (default: false) */
  fresh?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const QUOTE_CACHE_MS = 10_000;

type YahooQuote = Awaited<ReturnType<typeof yahooFinance.quote>>;

/** Leaves out quotes without a price or a change, so neither is ever shown as 0 */
function priced(quotes: YahooQuote[]): YahooQuote[] {
  return quotes.filter(quote => quote.regularMarketPrice && quote.regularMarketChangePercent !== undefined);
}

/** Null when Yahoo has no price, so a missing price is never mistaken for zero */
function toQuote(result: YahooQuote | undefined): Quote | null {
  if (!result?.regularMarketPrice) return null;
  return {
    symbol: result.symbol,
    price: result.regularMarketPrice,
    currency: result.currency,
    change: result.regularMarketChange ?? 0,
    changePercent: result.regularMarketChangePercent ?? 0,
    volume: result.regularMarketVolume ?? 0,
    marketCap: result.marketCap,
    pe: result.trailingPE,
    high52w: result.fiftyTwoWeekHigh || undefined, // Yahoo sends 0 when it has no value
    low52w: result.fiftyTwoWeekLow || undefined,
    priceTime: result.regularMarketTime,
    timeZone: result.exchangeTimezoneName,
  };
}

export async function getQuote(
  symbol: string,
  options: GetQuoteOptions = {}
): Promise<Quote | null> {
  const { fresh = false } = options;
  const cacheKey = `quote:${symbol}`;

  // Skip cache if: fresh requested, live mode enabled
  if (!fresh && !liveModeEnabled) {
    const cached = getCached<Quote>(cacheKey);
    if (cached) return cached;
  }

  try {
    const quote = toQuote(await yahooFinance.quote(symbol));
    if (!quote) return null;

    setCache(cacheKey, quote, QUOTE_CACHE_MS);
    cacheQuote(quote);
    return quote;
  } catch (error) {
    return getCachedQuote(symbol) ?? nullIfUnknownSymbol(error);
  }
}

export async function getQuotes(
  symbols: string[],
  options: GetQuoteOptions = {}
): Promise<Quote[]> {
  if (symbols.length === 0) return [];

  const { fresh = false } = options;

  // Check cache for all symbols first
  const cached: Quote[] = [];
  const uncached: string[] = [];

  if (!fresh && !liveModeEnabled) {
    for (const symbol of symbols) {
      const cachedQuote = getCached<Quote>(`quote:${symbol}`);
      if (cachedQuote) {
        cached.push(cachedQuote);
      } else {
        uncached.push(symbol);
      }
    }
  } else {
    uncached.push(...symbols);
  }

  // If all cached, return immediately
  if (uncached.length === 0) {
    return cached;
  }

  try {
    // Batch fetch all uncached symbols in ONE API call
    const results = await trackedApiCall(
      `quote/batch/${uncached.length}`,
      () => yahooFinance.quote(uncached),
      { dedupeKey: `quotes:${[...uncached].sort().join(',')}` }
    );

    const freshQuotes = results.map(toQuote).filter((quote): quote is Quote => quote !== null);
    for (const quote of freshQuotes) setCache(`quote:${quote.symbol}`, quote, QUOTE_CACHE_MS);
    if (freshQuotes.length > 0) cacheQuotes(freshQuotes);

    return inOrder(symbols, [...cached, ...freshQuotes]);
  } catch (error) {
    const available = [...cached, ...getCachedQuotes(uncached)];
    if (available.length === 0) nullIfUnknownSymbol(error);
    return inOrder(symbols, available);
  }
}

/**
 * The symbols Yahoo has no price for. Fails when it can't be reached, unlike getQuotes, which
 * then falls back on saved prices and leaves out the rest.
 */
export async function findUnknownSymbols(symbols: string[]): Promise<string[]> {
  try {
    const results = await trackedApiCall('quote/known', () => yahooFinance.quote(symbols), { essential: true });
    const known = results.filter(result => result.regularMarketPrice).map(result => result.symbol);
    return symbols.filter(symbol => !known.includes(symbol));
  } catch (error) {
    nullIfUnknownSymbol(error);
    return symbols;
  }
}

function inOrder(symbols: string[], quotes: Quote[]): Quote[] {
  return symbols.flatMap(symbol => quotes.find(quote => quote.symbol === symbol) ?? []);
}

// ═══════════════════════════════════════════════════════════════════════════
// Company Profile
// ═══════════════════════════════════════════════════════════════════════════

// Timeframe to days mapping (defined here for use in getCompanyProfile)
const TIMEFRAME_DAYS: Record<string, number> = {
  '1d': 1,
  '5d': 5,
  '1m': 30,
  '3m': 90,
  '6m': 180,
  '1y': 365,
  '5y': 1825,
  '10y': 3650,
  'max': 18250, // ~50 years - covers most stock histories
  'all': 18250,
};

export interface GetProfileOptions {
  /** Skip cache and fetch fresh data (default: false) */
  fresh?: boolean;
}

export async function getCompanyProfile(
  symbol: string,
  timeframe?: string,
  options: GetProfileOptions = {}
): Promise<CompanyProfile | null> {
  const { fresh = false } = options;
  const days = timeframe ? (TIMEFRAME_DAYS[timeframe] ?? 90) : 90;
  const cacheKey = `profile:${symbol}:${days}`;

  // Skip cache if fresh requested or live mode enabled
  if (!fresh && !liveModeEnabled) {
    const cached = getCached<CompanyProfile>(cacheKey);
    if (cached) return cached;
  }

  try {
    // Fetch comprehensive data using quoteSummary
    const result = await getQuoteSummary(symbol, [
      'price',
      'summaryProfile',
      'summaryDetail',
      'financialData',
      'defaultKeyStatistics',
      'earnings',
    ]);

    const price = result.price;
    const profile = result.summaryProfile;
    const detail = result.summaryDetail;
    const financial = result.financialData;
    const stats = result.defaultKeyStatistics;

    if (!price?.regularMarketPrice) return null;

    // Yahoo divides a price in one currency by results in another, so those ratios mean nothing
    const currency = price.currency ?? 'USD';
    const financialCurrency = financial?.financialCurrency ?? majorCurrency(currency);
    const sameCurrency = majorCurrency(currency) === financialCurrency;
    // For BRK-B Yahoo mixes in numbers of the A share, 1,500 times bigger
    const isOtherShareClass = (stats?.priceToBook ?? 1) < 0.01 && (stats?.bookValue ?? 0) > 0;
    const hasValuation = sameCurrency && !isOtherShareClass;
    // Yahoo divides pence by a book value in pounds
    const priceUnit = currency === majorCurrency(currency) ? 1 : 100;

    // For lenders, Yahoo takes expected loan losses off revenue: 115B for Bank of America when it reported 120B.
    // Visa also counts as "Credit Services", but it has EBITDA and lends nothing.
    const isLender = /^(Banks|Credit Services)/.test(profile?.industry ?? '') && financial?.ebitda === undefined;
    const results = isLender ? undefined : financial;

    // Fetch historical prices, performance returns and trailing results
    const [historicalDataWithDates, perfReturns, trailing] = await Promise.all([
      timeframe && timeframe in INTRADAY_SESSIONS
        ? getIntradayPrices(symbol, INTRADAY_SESSIONS[timeframe])
        : getHistoricalDataWithDates(symbol, days),
      getPerformanceReturns(symbol),
      getTrailingResults(symbol),
    ]);
    const historicalPrices = historicalDataWithDates.map(d => d.close);

    const companyProfile: CompanyProfile = {
      // Identity
      symbol: price.symbol ?? symbol,
      name: price.longName ?? price.shortName ?? symbol,
      description: profile?.longBusinessSummary ?? '',
      sector: profile?.sector ?? 'N/A',
      industry: profile?.industry ?? 'N/A',
      industryKey: profile?.industryKey ?? null,
      website: profile?.website ?? '',
      employees: profile?.fullTimeEmployees ?? null,

      // Price Data
      price: price.regularMarketPrice,
      currency,
      financialCurrency,
      change: price.regularMarketChange ?? 0,
      // quoteSummary returns decimals (0.08 = 8%), need to multiply by 100
      changePercent: (price.regularMarketChangePercent ?? 0) * 100,
      high52w: detail?.fiftyTwoWeekHigh || null, // Yahoo sends 0 when it has no value
      low52w: detail?.fiftyTwoWeekLow || null,
      avgVolume: detail?.averageVolume ?? null,

      // Market Data
      marketCap: price.marketCap ?? null,
      enterpriseValue: hasValuation ? stats?.enterpriseValue ?? null : null,
      sharesOutstanding: stats?.sharesOutstanding ?? null,
      floatShares: stats?.floatShares ?? null,
      beta: detail?.beta ?? null,

      // Financials (quoteSummary returns decimals for percentages)
      revenue: results?.totalRevenue ?? null,
      revenueGrowth: results?.revenueGrowth != null ? results.revenueGrowth * 100 : null,
      grossProfit: results?.grossProfits ?? null,
      grossMargin: results?.grossMargins ? results.grossMargins * 100 : null, // Yahoo sends 0 when there is none
      profitMargin: results?.profitMargins ? results.profitMargins * 100 : null, // 0 also means missing, as for KULR
      returnOnEquity: financial?.returnOnEquity != null ? financial.returnOnEquity * 100 : null,
      ebitda: financial?.ebitda ?? null,
      netIncome: stats?.netIncomeToCommon ?? null,
      eps: stats?.trailingEps ?? null,
      epsGrowth: stats?.earningsQuarterlyGrowth != null ? stats.earningsQuarterlyGrowth * 100 : null,
      ...trailing,

      // Balance Sheet
      totalCash: financial?.totalCash ?? null,
      totalDebt: financial?.totalDebt ?? null,
      debtToEquity: financial?.debtToEquity != null ? financial.debtToEquity / 100 : null, // Yahoo sends a percent
      currentRatio: financial?.currentRatio ?? null,
      bookValue: hasValuation ? stats?.bookValue ?? null : null,

      // Valuation
      peRatio: detail?.trailingPE ?? null,
      forwardPE: detail?.forwardPE ?? (currency === financialCurrency ? stats?.forwardPE : null) ?? null,
      pegRatio: stats?.pegRatio ?? null,
      priceToSales: sameCurrency && !isLender ? detail?.priceToSalesTrailing12Months ?? null : null,
      priceToBook: hasValuation && stats?.priceToBook != null ? stats.priceToBook / priceUnit : null,
      evToRevenue: hasValuation && !isLender ? stats?.enterpriseToRevenue ?? null : null,
      evToEbitda: hasValuation ? stats?.enterpriseToEbitda ?? null : null,

      // Dividends (quoteSummary returns decimals for percentages)
      dividendYield: detail?.dividendYield != null ? detail.dividendYield * 100 : null,
      dividendRate: detail?.dividendRate ?? null,
      payoutRatio: detail?.payoutRatio != null ? detail.payoutRatio * 100 : null,
      exDividendDate: detail?.exDividendDate ? new Date(detail.exDividendDate).toLocaleDateString('en-US', { timeZone: 'UTC' }) : null,

      // Analyst Data
      targetPrice: financial?.targetMeanPrice ?? null,
      targetHigh: financial?.targetHighPrice ?? null,
      targetLow: financial?.targetLowPrice ?? null,
      recommendationKey: financial?.recommendationKey ?? null,
      numberOfAnalysts: financial?.numberOfAnalystOpinions ?? null,

      // Performance & Chart Data
      asOfDate: price.regularMarketTime ?? null,
      ...perfReturns,
      historicalPrices,
      historicalData: historicalDataWithDates,
    };

    // 10 second cache for profiles (same as quotes for consistency)
    setCache(cacheKey, companyProfile, 10_000);
    return companyProfile;
  } catch (error) {
    return nullIfUnknownSymbol(error);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Stock Comparison
// ═══════════════════════════════════════════════════════════════════════════

export async function compareStocks(symbols: string[]): Promise<CompanyProfile[]> {
  const profiles = await Promise.all(symbols.map(s => getCompanyProfile(s)));
  return profiles.filter((p): p is CompanyProfile => p !== null);
}

// ═══════════════════════════════════════════════════════════════════════════
// Historical Data
// ═══════════════════════════════════════════════════════════════════════════

export interface HistoricalDataPoint {
  date: Date;
  close: number;
}

export async function getHistoricalData(
  symbol: string,
  days: number = HISTORICAL_DAYS
): Promise<number[]> {
  const dataWithDates = await getHistoricalDataWithDates(symbol, days);
  return dataWithDates.map(d => d.close);
}

export async function getHistoricalDataWithDates(
  symbol: string,
  days: number = HISTORICAL_DAYS
): Promise<HistoricalDataPoint[]> {
  const cacheKey = `historical-dates:${symbol}:${days}`;
  const cached = getCached<HistoricalDataPoint[]>(cacheKey);
  if (cached) return cached;

  try {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const result = await yahooFinance.chart(symbol, {
      period1: startDate,
      period2: endDate,
      interval: '1d',
    });

    const dataPoints: HistoricalDataPoint[] = result.quotes
      .filter((q) => q.date !== null && q.close !== null && q.close !== undefined)
      .map((q) => ({
        date: q.date!,
        close: q.close!,
      }));

    setCache(cacheKey, dataPoints, CACHE_TTL.historical);
    return dataPoints;
  } catch {
    return [];
  }
}

/** Trading days in the charts too short for one price a day */
const INTRADAY_SESSIONS: Record<string, number> = { '1d': 1, '5d': 5 };

/** A price every five minutes over the last trading days */
async function getIntradayPrices(symbol: string, sessions: number): Promise<HistoricalDataPoint[]> {
  try {
    const chart = await yahooFinance.chart(symbol, {
      // Long enough for five trading days over weekends and a holiday
      period1: new Date(Date.now() - 10 * DAY_MS),
      interval: '5m',
      includePrePost: false,
    });
    return lastSessions(chart, sessions).map(({ time, price }) => ({ date: time, close: price }));
  } catch {
    return [];
  }
}

export async function getHistoricalDataBatch(
  symbols: string[],
  days: number = HISTORICAL_DAYS
): Promise<Map<string, number[]>> {
  const results = await Promise.all(
    symbols.map(async (symbol) => ({
      symbol,
      data: await getHistoricalData(symbol, days),
    }))
  );

  return new Map(results.map((r) => [r.symbol, r.data]));
}

// ═══════════════════════════════════════════════════════════════════════════
// OHLCV Data with Timeframe Support
// ═══════════════════════════════════════════════════════════════════════════

export interface OHLCVBar {
  date: Date;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type ChartTimeframe = '1d' | '5d' | '1m' | '3m' | '6m' | '1y' | '5y';

const TIMEFRAME_CONFIG: Record<ChartTimeframe, { days: number; interval: '1d' | '1wk' | '1mo' }> = {
  '1d': { days: 1, interval: '1d' },
  '5d': { days: 5, interval: '1d' },
  '1m': { days: 30, interval: '1d' },
  '3m': { days: 90, interval: '1d' },
  '6m': { days: 180, interval: '1d' },
  '1y': { days: 365, interval: '1d' },
  '5y': { days: 1825, interval: '1wk' },
};

export async function getOHLCVData(
  symbol: string,
  timeframe: ChartTimeframe = '3m'
): Promise<OHLCVBar[]> {
  const config = TIMEFRAME_CONFIG[timeframe];
  const cacheKey = `ohlcv:${symbol}:${timeframe}`;
  const cached = getCached<OHLCVBar[]>(cacheKey);
  if (cached) return cached;

  try {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - config.days);

    const result = await yahooFinance.chart(symbol, {
      period1: startDate,
      period2: endDate,
      interval: config.interval,
    });

    const bars: OHLCVBar[] = result.quotes
      .filter(q =>
        q.date !== null &&
        q.open !== null &&
        q.high !== null &&
        q.low !== null &&
        q.close !== null &&
        q.volume !== null
      )
      .map(q => ({
        date: q.date!,
        open: q.open!,
        high: q.high!,
        low: q.low!,
        close: q.close!,
        volume: q.volume!,
      }));

    setCache(cacheKey, bars, CACHE_TTL.historical);
    return bars;
  } catch {
    return [];
  }
}

export function timeframeToDays(timeframe: ChartTimeframe): number {
  return TIMEFRAME_CONFIG[timeframe].days;
}

// ═══════════════════════════════════════════════════════════════════════════
// Intraday Data (for live mode)
// ═══════════════════════════════════════════════════════════════════════════

export interface IntradayBar {
  time: Date;
  price: number;
  volume: number;
}

export interface IntradayData {
  symbol: string;
  /** Currency of the prices; GBp means pence */
  currency: string;
  bars: IntradayBar[];
  dayOpen: number;
  dayHigh: number;
  dayLow: number;
  currentPrice: number;
  previousClose: number;
  change: number;
  changePercent: number;
  volume: number;
  avgVolume: number;
  relativeVolume: number;
  vwap: number;
  marketState: 'PRE' | 'REGULAR' | 'POST' | 'CLOSED';
  // Extended metrics
  fiftyTwoWeekHigh: number;
  fiftyTwoWeekLow: number;
  marketCap: number;
  peRatio: number | null;
  // Performance periods
  performance: {
    week: number | null;    // 5 day change %
    month: number | null;   // 1 month change %
    threeMonth: number | null;
    sixMonth: number | null;
    ytd: number | null;
    year: number | null;    // 52 week change %
  };
}

type IntradayChart = {
  quotes: Array<{ date: Date; close: number | null; volume: number | null }>;
  meta: { gmtoffset: number };
};

/** Only the bars of the newest trading days, in the exchange's own time zone */
function lastSessions({ quotes, meta }: IntradayChart, count: number): IntradayBar[] {
  const bars = quotes.flatMap(q => (q.close != null ? [{ time: q.date, price: q.close, volume: q.volume ?? 0 }] : []));
  const day = ({ time }: IntradayBar): string => exchangeTime(time, meta.gmtoffset).toISOString().slice(0, 10);
  const newest = [...new Set(bars.map(day))].slice(-count);
  return bars.filter(bar => newest.includes(day(bar)));
}

/** Yahoo's PREPRE and POSTPOST are the hours of the night, when nothing trades */
function toMarketState(state: string | undefined): IntradayData['marketState'] {
  return state === 'PRE' || state === 'REGULAR' || state === 'POST' ? state : 'CLOSED';
}

export async function getIntradayData(symbol: string): Promise<IntradayData | null> {
  // Short-term cache for intraday data (8 seconds) - reduces API calls in live mode
  // This is separate from the regular cache and works even in live mode
  const cacheKey = `intraday:${symbol}`;
  const cached = getCached<IntradayData>(cacheKey);
  if (cached) return cached;

  try {
    const now = new Date();

    // Fetch chart and quote data in parallel (with tracking and deduplication)
    const [chartResult, quoteResult, returns] = await Promise.all([
      trackedApiCall(
        `chart/${symbol}`,
        () => yahooFinance.chart(symbol, {
          // Long enough to reach the last session over a weekend or a holiday
          period1: new Date(now.getTime() - 7 * DAY_MS),
          period2: now,
          interval: '5m',
          includePrePost: false,
        }),
        { dedupeKey: `intraday-chart:${symbol}`, essential: true }
      ),
      trackedApiCall(
        `quoteSummary/${symbol}`,
        () => getQuoteSummary(symbol, ['price', 'summaryDetail']),
        { dedupeKey: `intraday-quote:${symbol}`, essential: true }
      ),
      getPerformanceReturns(symbol),
    ]);

    const meta = chartResult.meta;
    if (!meta) return null;

    const price = quoteResult.price;
    const summary = quoteResult.summaryDetail;

    const bars = lastSessions(chartResult, 1);

    // Calculate VWAP (Volume Weighted Average Price)
    let vwapNumerator = 0;
    let vwapDenominator = 0;
    for (const bar of bars) {
      vwapNumerator += bar.price * bar.volume;
      vwapDenominator += bar.volume;
    }
    const currentPrice = Number(price?.regularMarketPrice) || (meta.regularMarketPrice ?? bars[bars.length - 1]?.price ?? 0);
    const vwap = vwapDenominator > 0 ? vwapNumerator / vwapDenominator : currentPrice;

    const marketState = toMarketState(price?.marketState);

    // Calculate day high/low from bars if not in meta
    const barPrices = bars.map(b => b.price);
    const dayHigh = Number(price?.regularMarketDayHigh) || Number(meta.regularMarketDayHigh) || Math.max(...barPrices, 0);
    const dayLow = Number(price?.regularMarketDayLow) || Number(meta.regularMarketDayLow) || Math.min(...barPrices, Infinity);
    const totalVolume = Number(price?.regularMarketVolume) || bars.reduce((sum, b) => sum + b.volume, 0);

    // Get average volume from quote data (more reliable)
    const avgVolume = Number(summary?.averageVolume) || Number(price?.averageDailyVolume3Month) || 0;

    // Compare with the volume expected by this time of day, or with a full day once the session is over
    const { start, end } = meta.currentTradingPeriod.regular;
    const sessionProgress = marketState === 'REGULAR'
      ? Math.min((now.getTime() - start.getTime()) / (end.getTime() - start.getTime()), 1)
      : 1;
    const expectedVolume = avgVolume * sessionProgress;
    const relativeVolume = expectedVolume > 0 ? totalVolume / expectedVolume : 0;

    // Get 52-week data
    const fiftyTwoWeekHigh = Number(summary?.fiftyTwoWeekHigh) || 0;
    const fiftyTwoWeekLow = Number(summary?.fiftyTwoWeekLow) || 0;

    // Performance metrics - convert decimals to percentages
    const previousClose = Number(price?.regularMarketPreviousClose) || Number(meta.previousClose ?? meta.chartPreviousClose) || 0;

    const intradayData: IntradayData = {
      symbol: meta.symbol ?? symbol,
      currency: price?.currency ?? meta.currency ?? 'USD',
      bars,
      dayOpen: Number(price?.regularMarketOpen) || Number(meta.regularMarketOpen ?? meta.chartPreviousClose ?? currentPrice),
      dayHigh: dayHigh === -Infinity ? currentPrice : dayHigh,
      dayLow: dayLow === Infinity ? currentPrice : dayLow,
      currentPrice,
      previousClose,
      change: currentPrice - previousClose,
      changePercent: previousClose > 0 ? ((currentPrice - previousClose) / previousClose) * 100 : 0,
      volume: totalVolume,
      avgVolume,
      relativeVolume,
      vwap,
      marketState,
      // Extended metrics
      fiftyTwoWeekHigh,
      fiftyTwoWeekLow,
      marketCap: Number(price?.marketCap) || 0,
      peRatio: Number(summary?.trailingPE) || null,
      performance: {
        week: returns.oneWeekReturn,
        month: returns.oneMonthReturn,
        threeMonth: returns.threeMonthReturn,
        sixMonth: returns.sixMonthReturn,
        ytd: returns.ytdReturn,
        year: returns.oneYearReturn,
      },
    };

    // Cache for 8 seconds - short enough to stay fresh, long enough to reduce duplicate calls
    setCache(cacheKey, intradayData, 8_000);
    return intradayData;
  } catch {
    return null;
  }
}

export interface MarketContext {
  spy: { price: number; change: number; changePercent: number } | null;
  qqq: { price: number; change: number; changePercent: number } | null;
  vix: { value: number; change: number } | null;
}

export async function getMarketContextQuick(): Promise<MarketContext> {
  // Use short cache for market context to reduce API calls
  const cacheKey = 'market-context-quick';
  const cached = getCached<MarketContext>(cacheKey);
  if (cached) return cached;

  try {
    const quotes = await trackedApiCall(
      'quote/market-context',
      () => yahooFinance.quote(['SPY', 'QQQ', '^VIX']),
      { dedupeKey: 'market-context', essential: true }
    );
    const arr = priced(quotes);

    const spyQuote = arr.find(q => q.symbol === 'SPY');
    const qqqQuote = arr.find(q => q.symbol === 'QQQ');
    const vixQuote = arr.find(q => q.symbol === '^VIX');

    const context: MarketContext = {
      spy: spyQuote ? {
        price: spyQuote.regularMarketPrice ?? 0,
        change: spyQuote.regularMarketChange ?? 0,
        changePercent: spyQuote.regularMarketChangePercent ?? 0,
      } : null,
      qqq: qqqQuote ? {
        price: qqqQuote.regularMarketPrice ?? 0,
        change: qqqQuote.regularMarketChange ?? 0,
        changePercent: qqqQuote.regularMarketChangePercent ?? 0,
      } : null,
      vix: vixQuote ? {
        value: vixQuote.regularMarketPrice ?? 0,
        change: vixQuote.regularMarketChange ?? 0,
      } : null,
    };

    // Cache for 15 seconds to reduce API calls in live mode
    setCache(cacheKey, context, 15_000);
    return context;
  } catch {
    return { spy: null, qqq: null, vix: null };
  }
}

export function parseTimeframe(input: string): ChartTimeframe | null {
  const normalized = input.toLowerCase().trim();
  const valid: ChartTimeframe[] = ['1d', '5d', '1m', '3m', '6m', '1y', '5y'];
  return valid.includes(normalized as ChartTimeframe) ? (normalized as ChartTimeframe) : null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Performance Returns
// ═══════════════════════════════════════════════════════════════════════════

export interface PerformanceReturns {
  oneWeekReturn: number | null;
  oneMonthReturn: number | null;
  threeMonthReturn: number | null;
  sixMonthReturn: number | null;
  ytdReturn: number | null;
  oneYearReturn: number | null;
  threeYearReturn: number | null;
  fiveYearReturn: number | null;
  tenYearReturn: number | null;
}

/** The same moment with UTC fields that read as the exchange's local time */
function exchangeTime(date: Date, gmtOffsetSeconds: number): Date {
  return new Date(date.getTime() + gmtOffsetSeconds * 1000);
}

/** Every daily close of the last ten years, oldest first, on the exchange's own dates */
export async function getDailyCloses(symbol: string): Promise<DailyClose[]> {
  const cacheKey = `daily-closes:${symbol}`;
  const cached = getCached<DailyClose[]>(cacheKey);
  if (cached) return cached;

  const { quotes, meta } = await yahooFinance.chart(symbol, {
    period1: new Date(Date.now() - (10 * 366 + 14) * DAY_MS), // Two weeks more, to have a close before the first day
    interval: '1d',
  });
  const closes = quotes.flatMap(({ date, close }) =>
    close != null ? [{ date: exchangeTime(date, meta.gmtoffset), close }] : []
  );
  setCache(cacheKey, closes, CACHE_TTL.historical);
  return closes;
}

export async function getPerformanceReturns(symbol: string): Promise<PerformanceReturns> {
  const closes = await getDailyCloses(symbol).catch(() => []);
  const latest = closes.at(-1);
  const returns = calculateReturns(closes, latest?.close ?? 0, latest?.date);

  return {
    oneWeekReturn: returns.oneWeek,
    oneMonthReturn: returns.oneMonth,
    threeMonthReturn: returns.threeMonth,
    sixMonthReturn: returns.sixMonth,
    ytdReturn: returns.ytd,
    oneYearReturn: returns.oneYear,
    threeYearReturn: returns.threeYear,
    fiveYearReturn: returns.fiveYear,
    tenYearReturn: returns.tenYear,
  };
}

export async function getPerformanceReturnsBatch(
  symbols: string[]
): Promise<Map<string, PerformanceReturns>> {
  const results = await Promise.all(
    symbols.map(async (symbol) => ({
      symbol,
      returns: await getPerformanceReturns(symbol),
    }))
  );

  return new Map(results.map((r) => [r.symbol, r.returns]));
}

// ═══════════════════════════════════════════════════════════════════════════
// Search
// ═══════════════════════════════════════════════════════════════════════════

export type SymbolMatch = { symbol: string; name: string };
type YahooMatch = { symbol: string; quoteType: string; longname?: string; shortname?: string };

const MAX_MATCHES = 3;

/** Bonds and preferred shares such as F-PD, which share the company's name */
const isPreferredShare = (symbol: string): boolean => /-P[A-Z]?$/.test(symbol);

/** The best matches for a company name or a misspelled symbol, best first; none when Yahoo can't be reached */
export async function searchSymbol(query: string): Promise<SymbolMatch[]> {
  try {
    const { quotes } = await yahooFinance.search(query, {
      newsCount: 0,
      enableFuzzyQuery: !query.includes(' '), // Finds typos, but almost anything for several words
    });
    const matches = quotes
      .filter((quote): quote is typeof quote & YahooMatch => 'quoteType' in quote && quote.quoteType !== 'OPTION')
      .filter(({ symbol }) => symbol !== query.toUpperCase() && !isPreferredShare(symbol));
    if (matches.length === 0) return [];

    // After Tesla itself come funds, futures and foreign listings of Tesla, which only distract
    const [best] = matches;
    return matches
      .filter(match => match.quoteType === best.quoteType && (best.symbol.includes('.') || !match.symbol.includes('.')))
      .slice(0, MAX_MATCHES)
      .map(({ symbol, longname, shortname }) => ({ symbol, name: longname ?? shortname ?? symbol }));
  } catch {
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Market Overview
// ═══════════════════════════════════════════════════════════════════════════

export interface IndexQuote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  dayHigh: number | null;
  dayLow: number | null;
}

export interface SectorPerformance {
  name: string;
  symbol: string;
  changePercent: number;
}

export interface MarketMover {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
}

export interface MarketOverview {
  indices: IndexQuote[];
  sectors: SectorPerformance[];
  gainers: MarketMover[];
  losers: MarketMover[];
  vix: number | null;
  /** Counted over a fixed list of large companies; total says how many */
  breadth: {
    advancing: number;
    declining: number;
    total: number;
  };
  asOfDate: Date;
}

const INDEX_SYMBOLS = [
  { symbol: '^GSPC', name: 'S&P 500' },
  { symbol: '^IXIC', name: 'NASDAQ' },
  { symbol: '^DJI', name: 'DOW' },
  { symbol: '^RUT', name: 'Russell 2000' },
];

const SECTOR_ETFS = [
  { symbol: 'XLK', name: 'Technology' },
  { symbol: 'XLV', name: 'Healthcare' },
  { symbol: 'XLF', name: 'Financials' },
  { symbol: 'XLE', name: 'Energy' },
  { symbol: 'XLY', name: 'Consumer Disc.' },
  { symbol: 'XLP', name: 'Consumer Staples' },
  { symbol: 'XLI', name: 'Industrials' },
  { symbol: 'XLB', name: 'Materials' },
  { symbol: 'XLRE', name: 'Real Estate' },
  { symbol: 'XLU', name: 'Utilities' },
  { symbol: 'XLC', name: 'Communication' },
];

// Top 50 S&P 500 stocks by market cap for comprehensive coverage
const SP500_TOP_50 = [
  'AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'BRK-B', 'TSLA', 'UNH', 'JNJ',
  'JPM', 'V', 'XOM', 'PG', 'MA', 'HD', 'CVX', 'MRK', 'ABBV', 'LLY',
  'PEP', 'KO', 'COST', 'AVGO', 'TMO', 'WMT', 'MCD', 'CSCO', 'ACN', 'DHR',
  'ABT', 'VZ', 'NEE', 'ADBE', 'CRM', 'NKE', 'TXN', 'PM', 'UPS', 'RTX',
  'HON', 'QCOM', 'LOW', 'UNP', 'ORCL', 'IBM', 'CAT', 'GS', 'BA', 'AMGN',
];

// Legacy alias for backward compatibility
const MOVER_UNIVERSE = SP500_TOP_50;

// Additional market indicators
const MARKET_INDICATORS = [
  { symbol: '^TNX', name: '10Y Treasury' },
  { symbol: 'DX-Y.NYB', name: 'US Dollar Index' },
  { symbol: 'GC=F', name: 'Gold' },
  { symbol: 'CL=F', name: 'Crude Oil' },
  { symbol: 'BTC-USD', name: 'Bitcoin' },
];

export async function getMarketOverview(): Promise<MarketOverview> {
  const cacheKey = 'market-overview';
  const cached = getCached<MarketOverview>(cacheKey);
  if (cached) return cached;

  try {
    // Fetch all data in parallel
    const [indicesData, sectorsData, vixData, moversData] = await Promise.all([
      // Indices
      yahooFinance.quote(INDEX_SYMBOLS.map(i => i.symbol)),
      // Sector ETFs
      yahooFinance.quote(SECTOR_ETFS.map(s => s.symbol)),
      // VIX
      yahooFinance.quote('^VIX'),
      // Mover universe
      yahooFinance.quote(MOVER_UNIVERSE),
    ]);

    // Process indices
    const indices: IndexQuote[] = INDEX_SYMBOLS.flatMap(idx => {
      const data = priced(indicesData).find(d => d.symbol === idx.symbol);
      if (!data) return [];
      return {
        symbol: idx.symbol,
        name: idx.name,
        price: data.regularMarketPrice ?? 0,
        change: data.regularMarketChange ?? 0,
        changePercent: data.regularMarketChangePercent ?? 0,
        dayHigh: data.regularMarketDayHigh ?? null,
        dayLow: data.regularMarketDayLow ?? null,
      };
    });

    // Process sectors
    const sectors: SectorPerformance[] = SECTOR_ETFS.flatMap(sec => {
      const data = priced(sectorsData).find(d => d.symbol === sec.symbol);
      if (!data) return [];
      return {
        name: sec.name,
        symbol: sec.symbol,
        changePercent: data.regularMarketChangePercent ?? 0,
      };
    }).sort((a, b) => b.changePercent - a.changePercent);

    // Process movers
    const allMovers: MarketMover[] = priced(moversData)
      .map(d => ({
        symbol: d.symbol ?? '',
        name: d.longName ?? d.shortName ?? d.symbol ?? '',
        price: d.regularMarketPrice ?? 0,
        changePercent: d.regularMarketChangePercent ?? 0,
      }));

    // Sort for gainers and losers
    const sortedByChange = [...allMovers].sort((a, b) => b.changePercent - a.changePercent);
    const gainers = sortedByChange.slice(0, 5);
    const losers = sortedByChange.slice(-5).reverse();

    // Calculate breadth
    const advancing = allMovers.filter(m => m.changePercent > 0).length;
    const declining = allMovers.filter(m => m.changePercent < 0).length;

    // VIX
    const vix = vixData?.regularMarketPrice ?? null;

    const overview: MarketOverview = {
      indices,
      sectors,
      gainers,
      losers,
      vix,
      breadth: { advancing, declining, total: allMovers.length },
      asOfDate: new Date(),
    };

    setCache(cacheKey, overview, CACHE_TTL.marketOverview);
    return overview;
  } catch {
    throw new Error(MARKET_OUTAGE);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Events Calendar
// ═══════════════════════════════════════════════════════════════════════════

export interface EarningsEventInfo {
  symbol: string;
  name: string;
  date: Date;
  estimate: number | null;
}

export interface DividendEventInfo {
  symbol: string;
  name: string;
  exDate: Date;
  amount: number | null;
  yield: number | null;
}

export interface EventsCalendar {
  earnings: EarningsEventInfo[];
  dividends: DividendEventInfo[];
  asOfDate: Date;
}

export async function getEventsCalendar(symbols: string[]): Promise<EventsCalendar> {
  if (symbols.length === 0) {
    return { earnings: [], dividends: [], asOfDate: new Date() };
  }

  const earnings: EarningsEventInfo[] = [];
  const dividends: DividendEventInfo[] = [];
  const now = new Date();
  const startOfDay = new Date(now.getTime() - (now.getTime() % DAY_MS)); // Ex-dividend dates are midnight UTC
  const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  await Promise.all(
    symbols.map(async (symbol) => {
      try {
        const result = await getQuoteSummary(symbol, ['calendarEvents', 'price', 'summaryDetail']);

        const calendar = result.calendarEvents;
        const price = result.price;
        const detail = result.summaryDetail;
        const name = price?.longName ?? price?.shortName ?? symbol;

        // Check for upcoming earnings
        if (calendar?.earnings?.earningsDate) {
          const earningsDates = calendar.earnings.earningsDate;
          for (const date of earningsDates) {
            const earningsDate = new Date(date);
            if (earningsDate >= now && earningsDate <= thirtyDaysFromNow) {
              earnings.push({
                symbol,
                name,
                date: earningsDate,
                estimate: calendar.earnings.earningsAverage ?? null,
              });
              break; // A date that isn't confirmed comes as a range
            }
          }
        }

        // Check for upcoming dividends
        if (calendar?.exDividendDate) {
          const exDate = new Date(calendar.exDividendDate);
          if (exDate >= startOfDay && exDate <= thirtyDaysFromNow) {
            dividends.push({
              symbol,
              name,
              exDate,
              amount: calendar.dividendDate ? detail?.dividendRate ?? null : null,
              yield: detail?.dividendYield ?? null,
            });
          }
        }
      } catch {
        // Skip symbols that fail
      }
    })
  );

  // Sort by date
  earnings.sort((a, b) => a.date.getTime() - b.date.getTime());
  dividends.sort((a, b) => a.exDate.getTime() - b.exDate.getTime());

  return {
    earnings,
    dividends,
    asOfDate: new Date(),
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// News Feed
// ═══════════════════════════════════════════════════════════════════════════

export interface NewsArticle {
  title: string;
  publisher: string;
  link: string;
  publishedAt: Date;
  symbols: string[];
}

/** Yahoo needs one request per symbol, so news covers no more than this many */
export const MAX_NEWS_SYMBOLS = 5;

export async function getNewsFeed(symbols: string[] = []): Promise<NewsArticle[]> {
  // Yahoo tags the day's market stories with the Dow; under SPY it mostly has retirement and fund advice
  const queries = symbols.length > 0 ? symbols.slice(0, MAX_NEWS_SYMBOLS) : ['^DJI'];
  const cacheKey = `news:${queries.join(',')}`;
  const cached = getCached<NewsArticle[]>(cacheKey);
  if (cached) return cached;

  const searches = await Promise.allSettled(queries.map(query => yahooFinance.search(query, { newsCount: 10 })));
  const failure = searches.find(search => search.status === 'rejected');
  if (failure && searches.every(search => search.status === 'rejected')) nullIfUnknownSymbol(failure.reason);

  const byTitle = new Map<string, NewsArticle>();
  searches.forEach((search, i) => {
    if (search.status === 'rejected') return;
    for (const item of search.value.news) {
      byTitle.set(item.title, {
        title: item.title,
        publisher: item.publisher ?? 'Unknown',
        link: item.link ?? '',
        publishedAt: new Date(item.providerPublishTime ?? Date.now()),
        symbols: item.relatedTickers ?? [queries[i]],
      });
    }
  });

  const articles = [...byTitle.values()]
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime())
    .slice(0, 15);
  if (articles.length > 0) setCache(cacheKey, articles, CACHE_TTL.news);
  return articles;
}

// ═══════════════════════════════════════════════════════════════════════════
// Article Content Fetching
// ═══════════════════════════════════════════════════════════════════════════

export interface ArticleContent {
  title: string;
  byline: string | null;
  content: string;
  textContent: string;
  siteName: string | null;
  excerpt: string | null;
}

const execFileAsync = promisify(execFile);
const BROWSER_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36';

export async function fetchArticleContent(url: string): Promise<ArticleContent | null> {
  try {
    // Use curl to fetch (handles Yahoo's large headers that break Node.js http parser)
    // No shell: the address comes from the news feed. Not blocking, so Ctrl+C still works.
    const { stdout: html } = await execFileAsync(
      'curl',
      ['-sL', '--proto', '=http,https', '--max-time', '15', '-A', BROWSER_USER_AGENT, '--', url],
      { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024, timeout: 20000 }
    );

    if (!html || html.length < 100) {
      return null;
    }

    // Parse with JSDOM
    const dom = new JSDOM(html, { url });
    const doc = dom.window.document;

    // Use Readability to extract article content
    const reader = new Readability(doc);
    const article = reader.parse();

    if (!article) {
      return null;
    }

    return {
      title: article.title ?? 'Untitled',
      byline: article.byline ?? null,
      content: article.content ?? '',
      textContent: htmlToText(article.content ?? ''),
      siteName: article.siteName ?? null,
      excerpt: article.excerpt ?? null,
    };
  } catch {
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Market Brief - Comprehensive Market Intelligence
// ═══════════════════════════════════════════════════════════════════════════

export interface MarketIndicator {
  name: string;
  value: number;
  change: number;
  changePercent: number;
}

export interface IndexWithHistory {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  weekChange: number | null;
  monthChange: number | null;
  ytdChange: number | null;
}

export interface SectorWithContext {
  name: string;
  symbol: string;
  changePercent: number;
  weekChange: number | null;
}

export interface MoverWithContext {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  volume: number | null;
  avgVolume: number | null;
  marketCap: number | null;
}

export interface UpcomingEarnings {
  symbol: string;
  name: string;
  date: Date;
  estimate: number | null;
  marketCap: number | null;
}

export interface MarketBriefData {
  // Timestamp
  asOfDate: Date;
  /** The day the stock prices are from: "today" or "Fri close" */
  priceDay?: string;

  // Major indices with historical context
  indices: IndexWithHistory[];

  // Market indicators (VIX, yields, dollar, commodities, crypto)
  indicators: {
    vix: MarketIndicator | null;
    /** value is a yield in percent, so change is in points: times 100 for basis points */
    treasury10Y: MarketIndicator | null;
    dollarIndex: MarketIndicator | null;
    gold: MarketIndicator | null;
    oil: MarketIndicator | null;
    bitcoin: MarketIndicator | null;
  };

  // Sectors ranked by performance
  sectors: SectorWithContext[];

  // Top movers
  gainers: MoverWithContext[];
  losers: MoverWithContext[];

  /** Counted over a fixed list of large companies; total says how many */
  breadth: {
    advancing: number;
    declining: number;
    unchanged: number;
    total: number;
  };

  // News
  topNews: NewsArticle[];

  // Upcoming earnings (next 7 days, major companies)
  upcomingEarnings: UpcomingEarnings[];
}

export async function getMarketBriefData(): Promise<MarketBriefData> {
  const cacheKey = 'market-brief';
  const cached = getCached<MarketBriefData>(cacheKey);
  if (cached) return cached;

  try {
    // Fetch all data in parallel
    const [
      indicesData,
      sectorsData,
      indicatorsData,
      moversData,
      newsData,
    ] = await Promise.all([
      // Indices
      yahooFinance.quote(INDEX_SYMBOLS.map(i => i.symbol)),
      // Sectors
      yahooFinance.quote(SECTOR_ETFS.map(s => s.symbol)),
      // Market indicators (VIX + others)
      yahooFinance.quote(['^VIX', ...MARKET_INDICATORS.map(m => m.symbol)]),
      // Top 50 stocks for movers
      yahooFinance.quote(SP500_TOP_50),
      // News
      getNewsFeed().catch(() => []),
    ]);

    // Process indices
    const indexQuotes = priced(indicesData);
    const indices: IndexWithHistory[] = await Promise.all(
      INDEX_SYMBOLS.filter(idx => indexQuotes.some(d => d.symbol === idx.symbol)).map(async (idx) => {
        const data = indexQuotes.find(d => d.symbol === idx.symbol);
        const returns = await getPerformanceReturns(idx.symbol);

        return {
          symbol: idx.symbol,
          name: idx.name,
          price: data?.regularMarketPrice ?? 0,
          change: data?.regularMarketChange ?? 0,
          changePercent: data?.regularMarketChangePercent ?? 0,
          weekChange: returns.oneWeekReturn,
          monthChange: returns.oneMonthReturn,
          ytdChange: returns.ytdReturn,
        };
      })
    );

    // Process indicators
    const indicatorsArray = priced(indicatorsData);

    const findIndicator = (symbol: string): MarketIndicator | null => {
      const data = indicatorsArray.find(d => d.symbol === symbol);
      if (!data) return null;
      return {
        name: MARKET_INDICATORS.find(m => m.symbol === symbol)?.name ?? symbol,
        value: data.regularMarketPrice ?? 0,
        change: data.regularMarketChange ?? 0,
        changePercent: data.regularMarketChangePercent ?? 0,
      };
    };

    const vixData = indicatorsArray.find(d => d.symbol === '^VIX');
    const indicators = {
      vix: vixData ? {
        name: 'VIX',
        value: vixData.regularMarketPrice ?? 0,
        change: vixData.regularMarketChange ?? 0,
        changePercent: vixData.regularMarketChangePercent ?? 0,
      } : null,
      treasury10Y: findIndicator('^TNX'),
      dollarIndex: findIndicator('DX-Y.NYB'),
      gold: findIndicator('GC=F'),
      oil: findIndicator('CL=F'),
      bitcoin: findIndicator('BTC-USD'),
    };

    // Process sectors with week change
    const sectorQuotes = priced(sectorsData);
    const sectors: SectorWithContext[] = await Promise.all(
      SECTOR_ETFS.filter(sec => sectorQuotes.some(d => d.symbol === sec.symbol)).map(async (sec) => {
        const data = sectorQuotes.find(d => d.symbol === sec.symbol);
        const { oneWeekReturn } = await getPerformanceReturns(sec.symbol);

        return {
          name: sec.name,
          symbol: sec.symbol,
          changePercent: data?.regularMarketChangePercent ?? 0,
          weekChange: oneWeekReturn,
        };
      })
    );
    sectors.sort((a, b) => b.changePercent - a.changePercent);

    // Process movers
    const allMovers: MoverWithContext[] = priced(moversData)
      .map(d => ({
        symbol: d.symbol ?? '',
        name: d.longName ?? d.shortName ?? d.symbol ?? '',
        price: d.regularMarketPrice ?? 0,
        change: d.regularMarketChange ?? 0,
        changePercent: d.regularMarketChangePercent ?? 0,
        volume: d.regularMarketVolume ?? null,
        avgVolume: d.averageDailyVolume3Month ?? null,
        marketCap: d.marketCap ?? null,
      }));

    const sortedMovers = [...allMovers].sort((a, b) => b.changePercent - a.changePercent);
    const gainers = sortedMovers.slice(0, 8);
    const losers = sortedMovers.slice(-8).reverse();

    // Calculate breadth
    const advancing = allMovers.filter(m => m.changePercent > 0).length;
    const declining = allMovers.filter(m => m.changePercent < 0).length;
    const unchanged = allMovers.filter(m => m.changePercent === 0).length;

    // Get upcoming earnings for major companies
    const upcomingEarnings: UpcomingEarnings[] = [];
    const now = new Date();
    const oneWeekFromNow = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    // Check earnings for top 20 stocks
    await Promise.all(
      SP500_TOP_50.slice(0, 20).map(async (symbol) => {
        try {
          const result = await getQuoteSummary(symbol, ['calendarEvents', 'price']);

          const calendar = result.calendarEvents;
          const price = result.price;

          if (calendar?.earnings?.earningsDate) {
            for (const date of calendar.earnings.earningsDate) {
              const earningsDate = new Date(date);
              if (earningsDate >= now && earningsDate <= oneWeekFromNow) {
                upcomingEarnings.push({
                  symbol,
                  name: price?.longName ?? price?.shortName ?? symbol,
                  date: earningsDate,
                  estimate: calendar.earnings.earningsAverage ?? null,
                  marketCap: price?.marketCap ?? null,
                });
              }
            }
          }
        } catch {
          // Skip on error
        }
      })
    );

    upcomingEarnings.sort((a, b) => a.date.getTime() - b.date.getTime());

    const briefData: MarketBriefData = {
      asOfDate: new Date(),
      priceDay: indexQuotes[0] && describePriceDay({
        priceTime: indexQuotes[0].regularMarketTime,
        timeZone: indexQuotes[0].exchangeTimezoneName,
      }),
      indices,
      indicators,
      sectors,
      gainers,
      losers,
      breadth: { advancing, declining, unchanged, total: allMovers.length },
      topNews: newsData.slice(0, 8),
      upcomingEarnings: upcomingEarnings.slice(0, 6),
    };

    setCache(cacheKey, briefData, CACHE_TTL.marketOverview);
    return briefData;
  } catch {
    throw new Error(MARKET_OUTAGE);
  }
}
