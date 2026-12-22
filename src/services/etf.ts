import { nullIfUnknownSymbol, yahooFinance } from './market/client.js';
import { getQuoteSummary } from './market/quoteSummary.js';
import type { ETFProfile, ETFHolding } from '../types/index.js';
import { CACHE_TTL } from '../constants/index.js';
import { getQuotes, getPerformanceReturnsBatch } from './market.js';
import { calculateReturns, monthsBefore, type DailyClose, type PeriodReturns } from '../utils/returns.js';

// Simple in-memory cache
const cache = new Map<string, { data: unknown; expires: number }>();

function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    cache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCache(key: string, data: unknown, ttlMs: number) {
  cache.set(key, { data, expires: Date.now() + ttlMs });
}

// Sector name mapping for display
const SECTOR_NAMES: Record<string, string> = {
  realestate: 'Real Estate',
  consumer_cyclical: 'Consumer Cyclical',
  basic_materials: 'Basic Materials',
  consumer_defensive: 'Consumer Defensive',
  technology: 'Technology',
  communication_services: 'Communication Services',
  financial_services: 'Financial Services',
  utilities: 'Utilities',
  industrials: 'Industrials',
  energy: 'Energy',
  healthcare: 'Healthcare',
};

// ═══════════════════════════════════════════════════════════════════════════
// Returns
// ═══════════════════════════════════════════════════════════════════════════

const CHART_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

type FundHistory = { dailyPrices: DailyClose[]; returns: PeriodReturns };

function perYear(totalPercent: number | null, years: number): number | null {
  return totalPercent === null ? null : ((1 + totalPercent / 100) ** (1 / years) - 1) * 100;
}

async function getFundHistory(symbol: string): Promise<FundHistory> {
  const now = new Date();
  // A month more than five years, so there is a close before the five-year mark
  const { quotes } = await yahooFinance.chart(symbol, { period1: monthsBefore(now, 61), interval: '1d' });

  const dailyPrices = quotes.flatMap(({ date, close }) => (close ? { date, close } : []));
  // Yahoo lowers older closes by each dividend paid since, so these returns include dividends
  const withDividends = quotes.flatMap(({ date, adjclose }) => (adjclose ? { date, close: adjclose } : []));
  const latest = withDividends.at(-1)?.close ?? 0;
  const returns = calculateReturns(withDividends, latest, now);

  return {
    dailyPrices: dailyPrices.filter(({ date }) => now.getTime() - date.getTime() <= CHART_DAYS * DAY_MS),
    returns: { ...returns, threeYear: perYear(returns.threeYear, 3), fiveYear: perYear(returns.fiveYear, 5) },
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// ETF Profile
// ═══════════════════════════════════════════════════════════════════════════

export async function getETFProfile(symbol: string): Promise<ETFProfile | null> {
  const cacheKey = `etf:${symbol}`;
  const cached = getCached<ETFProfile>(cacheKey);
  if (cached) return cached;

  try {
    // Fetch ETF-specific data using quoteSummary
    const result = await getQuoteSummary(symbol, [
      'price',
      'summaryDetail',
      'fundProfile',
      'topHoldings',
      'fundPerformance',
      'defaultKeyStatistics',
    ]);

    const price = result.price;
    const detail = result.summaryDetail;
    const fundProfile = result.fundProfile;
    const topHoldings = result.topHoldings;
    const fundPerformance = result.fundPerformance;
    const stats = result.defaultKeyStatistics;

    // A company has no holdings or fees to show here
    if (!price?.regularMarketPrice || !['ETF', 'MUTUALFUND'].includes(price.quoteType ?? '')) return null;

    // Extract top holdings (basic info first)
    const holdingsBasic: ETFHolding[] = (topHoldings?.holdings ?? []).map((h) => ({
      symbol: h.symbol ?? '',
      name: h.holdingName ?? '',
      weight: (h.holdingPercent ?? 0) * 100, // Convert to percentage
    }));

    // Fetch performance data for top 10 holdings
    const holdingSymbols = holdingsBasic
      .slice(0, 10)
      .map(h => h.symbol)
      .filter(s => s && s.length > 0);

    let holdingsWithPerf: ETFHolding[] = holdingsBasic;

    if (holdingSymbols.length > 0) {
      try {
        // Fetch quotes and performance returns in parallel
        const [quotes, perfReturns] = await Promise.all([
          getQuotes(holdingSymbols),
          getPerformanceReturnsBatch(holdingSymbols),
        ]);

        const quoteMap = new Map(quotes.map(q => [q.symbol, q]));

        holdingsWithPerf = holdingsBasic.map(h => {
          const quote = quoteMap.get(h.symbol);
          const perf = perfReturns.get(h.symbol);
          if (quote) {
            return {
              ...h,
              price: quote.price,
              changePercent: quote.changePercent,
              threeMonthReturn: perf?.threeMonthReturn ?? undefined,
              ytdReturn: perf?.ytdReturn ?? undefined,
            };
          }
          return h;
        });
      } catch {
        // If quote fetch fails, continue with basic holdings
        holdingsWithPerf = holdingsBasic;
      }
    }

    const holdings = holdingsWithPerf;

    // Extract sector weights
    const sectorWeights: Record<string, number> = {};
    if (topHoldings?.sectorWeightings) {
      for (const sectorObj of topHoldings.sectorWeightings) {
        for (const [key, value] of Object.entries(sectorObj)) {
          if (typeof value === 'number' && value > 0) {
            const displayName = SECTOR_NAMES[key] ?? key;
            sectorWeights[displayName] = value * 100; // Convert to percentage
          }
        }
      }
    }

    const { dailyPrices, returns } = await getFundHistory(symbol);

    // Yahoo compares a bond or gold fund with an index of its own kind, so its beta of 1 says nothing about stocks
    const isStockFund = (topHoldings?.stockPosition ?? 0) > 0.5;
    const risk = fundPerformance?.riskOverviewStatistics?.riskStatistics?.find(({ year }) => year === '5y');

    const etfProfile: ETFProfile = {
      // Identity
      symbol: price.symbol ?? symbol,
      name: price.longName ?? price.shortName ?? symbol,
      family: fundProfile?.family ?? stats?.fundFamily ?? null,
      category: fundProfile?.categoryName ?? null,
      inceptionDate: stats?.fundInceptionDate ? new Date(stats.fundInceptionDate) : null,

      // Data timestamp
      asOfDate: new Date(),

      // Price & Yield
      price: price.regularMarketPrice,
      currency: price.currency ?? 'USD',
      change: price.regularMarketChange ?? 0,
      changePercent: (price.regularMarketChangePercent ?? 0) * 100,
      yield: stats?.yield ? stats.yield * 100 : (detail?.yield ? detail.yield * 100 : null),

      // Costs & Size
      expenseRatio: fundProfile?.feesExpensesInvestment?.annualReportExpenseRatio
        ? fundProfile.feesExpensesInvestment.annualReportExpenseRatio * 100
        : (stats?.annualReportExpenseRatio ? stats.annualReportExpenseRatio * 100 : null),
      totalAssets: stats?.totalAssets ?? detail?.totalAssets ?? null,

      // Holdings
      topHoldings: holdings,
      holdingsCount: null, // Yahoo sends the ten largest and not how many there are

      // Allocation
      stockPosition: topHoldings?.stockPosition ? topHoldings.stockPosition * 100 : null,
      bondPosition: topHoldings?.bondPosition ? topHoldings.bondPosition * 100 : null,
      cashPosition: topHoldings?.cashPosition ? topHoldings.cashPosition * 100 : null,

      // Sector Weights
      sectorWeights,

      // Performance
      oneMonthReturn: returns.oneMonth,
      threeMonthReturn: returns.threeMonth,
      sixMonthReturn: returns.sixMonth,
      ytdReturn: returns.ytd,
      oneYearReturn: returns.oneYear,
      threeYearReturn: returns.threeYear,
      fiveYearReturn: returns.fiveYear,

      // Risk; Yahoo sends 0 for funds younger than five years
      beta: (isStockFund && risk?.beta) || null,
      sharpeRatio: risk?.sharpeRatio || null,

      // Historical prices
      historicalPrices: dailyPrices.map(({ close }) => close),
      historicalData: dailyPrices,
    };

    setCache(cacheKey, etfProfile, CACHE_TTL.quote);
    return etfProfile;
  } catch (error) {
    return nullIfUnknownSymbol(error);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// ETF Comparison
// ═══════════════════════════════════════════════════════════════════════════

export async function compareETFs(symbols: string[]): Promise<ETFProfile[]> {
  const results = await Promise.all(symbols.map(getETFProfile));
  return results.filter((etf): etf is ETFProfile => etf !== null);
}
