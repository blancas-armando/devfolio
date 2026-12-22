/**
 * Historical Analysis Service
 * Fetches comprehensive historical data for deep-dive analysis
 */

import { getCached, nullIfUnknownSymbol, setCache } from './market/client.js';
import { getQuoteSummary } from './market/quoteSummary.js';
import { getFreeCashFlow, getNumber, getOperatingIncome, getRevenue, getStatements, isRevenueHidden, type StatementRow } from './market/statements.js';
import { getCompanyProfile, getDailyCloses } from './market.js';
import { CACHE_TTL } from '../constants/index.js';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export type HistoryPeriod = 'annual' | 'quarterly';

export interface HistoricalMetric {
  year: number;
  quarter?: number;  // 1-4 for quarterly data
  value: number | null;
}

export interface ValuationRange {
  current: number | null;
  fiveYearAvg: number | null;
  fiveYearHigh: number | null;
  fiveYearLow: number | null;
}

/** From the daily closes of the last ten years */
export interface PriceMilestone {
  allTimeHigh: number | null;
  allTimeHighDate: Date | null;
  allTimeLow: number | null;
  allTimeLowDate: Date | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
}

export interface DividendHistory {
  currentYield: number | null;
  fiveYearAvgYield: number | null;
  payoutRatio: number | null;
  dividendGrowthRate: number | null;
  consecutiveYears: number | null;
  annualDividends: HistoricalMetric[];
}

export interface HistoricalAnalysis {
  symbol: string;
  name: string;
  period: HistoryPeriod;
  /** Currency of the price; GBp means pence */
  currency: string;
  /** Currency of revenue, earnings per share and cash flow */
  financialCurrency: string;

  // Revenue history (5 years annual, 8 quarters)
  revenueHistory: HistoricalMetric[];
  revenueGrowthRate: number | null;
  isRevenueHidden: boolean;

  // EPS history (5 years)
  epsHistory: HistoricalMetric[];
  epsGrowthRate: number | null;

  // Free Cash Flow history
  fcfHistory: HistoricalMetric[];

  // Margin history
  grossMarginHistory: HistoricalMetric[];
  operatingMarginHistory: HistoricalMetric[];
  /** Some operating margins leave out special charges, as the reported figure is missing */
  isOperatingMarginAdjusted: boolean;
  netMarginHistory: HistoricalMetric[];

  // Valuation ranges
  peRatio: ValuationRange;
  psRatio: ValuationRange;
  evRevenue: number | null;
  evEbitda: number | null;
  evFcf: number | null;

  // Price milestones
  priceMilestones: PriceMilestone;

  // Dividend history (if applicable)
  dividendHistory: DividendHistory | null;

  // Performance returns
  returns: {
    oneMonth: number | null;
    threeMonth: number | null;
    sixMonth: number | null;
    ytd: number | null;
    oneYear: number | null;
    threeYear: number | null;
    fiveYear: number | null;
    tenYear: number | null;
  };

  /** When the price is from */
  asOfDate: Date | null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Function
// ═══════════════════════════════════════════════════════════════════════════

const HISTORY_YEARS = 10;
const TWO_WEEKS_MS = 14 * 24 * 60 * 60 * 1000;

/** Growth per year between the oldest and the newest value, by date, as a period can be missing */
export function getGrowthRate(metrics: HistoricalMetric[]): number | null {
  const known = metrics.filter(metric => metric.value !== null);
  const newest = known.at(0);
  const oldest = known.at(-1);
  if (!newest?.value || !oldest?.value || newest === oldest || oldest.value <= 0 || newest.value <= 0) return null;

  const years = newest.year - oldest.year + ((newest.quarter ?? 0) - (oldest.quarter ?? 0)) / 4;
  return ((newest.value / oldest.value) ** (1 / years) - 1) * 100;
}

/** Two weeks earlier, because a year of exactly 52 weeks can end a few days into the next one */
function toPeriod({ endDate }: StatementRow, period: HistoryPeriod): { year: number; quarter?: number } {
  const date = new Date(endDate.getTime() - TWO_WEEKS_MS);
  const year = date.getUTCFullYear();
  return period === 'annual' ? { year } : { year, quarter: Math.floor(date.getUTCMonth() / 3) + 1 };
}

/** Statements for the period asked for, or yearly ones when Yahoo can't send the quarters */
async function getHistoryRows(symbol: string, period: HistoryPeriod): Promise<{ rows: StatementRow[]; period: HistoryPeriod }> {
  const rows = await getStatements(symbol, period, HISTORY_YEARS).catch(() => []);
  if (rows.length > 0 || period === 'annual') return { rows: rows.slice(0, period === 'quarterly' ? 8 : 5), period };
  return getHistoryRows(symbol, 'annual');
}

async function getDividendHistory(symbol: string): Promise<DividendHistory> {
  const { summaryDetail } = await getQuoteSummary(symbol, ['summaryDetail']);
  const { dividendYield, fiveYearAvgDividendYield, payoutRatio } = summaryDetail ?? {};
  return {
    currentYield: dividendYield != null ? dividendYield * 100 : null,
    fiveYearAvgYield: fiveYearAvgDividendYield ?? null, // Already a percent, unlike the other two
    payoutRatio: payoutRatio != null ? payoutRatio * 100 : null,
    dividendGrowthRate: null, // Would need more data
    consecutiveYears: null, // Would need more data
    annualDividends: [],
  };
}

export async function getHistoricalAnalysis(
  symbol: string,
  period: HistoryPeriod = 'annual'
): Promise<HistoricalAnalysis | null> {
  const upperSymbol = symbol.toUpperCase();
  const cacheKey = `history:${upperSymbol}:${period}`;
  const cached = getCached<HistoricalAnalysis>(cacheKey);
  if (cached) return cached;

  try {
    // The profile already holds returns and ratios; reusing it keeps this screen and the stock screen equal
    const [profile, history] = await Promise.all([getCompanyProfile(upperSymbol), getHistoryRows(upperSymbol, period)]);
    if (!profile) return null;
    const closes = await getDailyCloses(upperSymbol);

    const toMetrics = (getValue: (row: StatementRow) => number | null): HistoricalMetric[] =>
      history.rows.map(row => ({ ...toPeriod(row, history.period), value: getValue(row) }));

    const toMargin = (getAmount: (row: StatementRow) => number | null): HistoricalMetric[] =>
      toMetrics(row => {
        const revenue = getRevenue(row);
        const amount = getAmount(row);
        return revenue && amount !== null ? (amount / revenue) * 100 : null;
      });

    const revenueHistory = toMetrics(getRevenue);
    const epsHistory = toMetrics(row => getNumber(row, 'dilutedEPS', 'basicEPS'));

    const byPrice = [...closes].sort((a, b) => a.close - b.close);
    const lowest = byPrice.at(0);
    const highest = byPrice.at(-1);

    const { enterpriseValue, freeCashFlow } = profile;
    const currentOnly = (current: number | null): ValuationRange => ({
      current,
      fiveYearAvg: null, // Would need historical ratios
      fiveYearHigh: null,
      fiveYearLow: null,
    });

    const analysis: HistoricalAnalysis = {
      symbol: profile.symbol,
      name: profile.name,
      period: history.period,
      currency: profile.currency,
      financialCurrency: profile.financialCurrency,

      revenueHistory,
      revenueGrowthRate: getGrowthRate(revenueHistory),
      isRevenueHidden: isRevenueHidden(history.rows),

      epsHistory,
      epsGrowthRate: getGrowthRate(epsHistory),

      fcfHistory: toMetrics(getFreeCashFlow),

      grossMarginHistory: toMargin(row => getNumber(row, 'grossProfit')),
      operatingMarginHistory: toMargin(row => getOperatingIncome(row).amount),
      isOperatingMarginAdjusted: history.rows.some(row => getOperatingIncome(row).isAdjusted),
      netMarginHistory: toMargin(row => getNumber(row, 'netIncome')),

      peRatio: currentOnly(profile.peRatio),
      psRatio: currentOnly(profile.priceToSales),

      evRevenue: profile.evToRevenue,
      evEbitda: profile.evToEbitda,
      evFcf: enterpriseValue !== null && freeCashFlow !== null && freeCashFlow > 0 ? enterpriseValue / freeCashFlow : null,

      priceMilestones: {
        allTimeHigh: highest?.close ?? null,
        allTimeHighDate: highest?.date ?? null,
        allTimeLow: lowest?.close ?? null,
        allTimeLowDate: lowest?.date ?? null,
        fiftyTwoWeekHigh: profile.high52w,
        fiftyTwoWeekLow: profile.low52w,
      },

      dividendHistory: profile.dividendYield ? await getDividendHistory(upperSymbol) : null,

      returns: {
        oneMonth: profile.oneMonthReturn,
        threeMonth: profile.threeMonthReturn,
        sixMonth: profile.sixMonthReturn,
        ytd: profile.ytdReturn,
        oneYear: profile.oneYearReturn,
        threeYear: profile.threeYearReturn,
        fiveYear: profile.fiveYearReturn,
        tenYear: profile.tenYearReturn,
      },

      asOfDate: profile.asOfDate,
    };

    setCache(cacheKey, analysis, CACHE_TTL.quote * 4);
    return analysis;
  } catch (error) {
    return nullIfUnknownSymbol(error);
  }
}
