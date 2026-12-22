/**
 * Earnings Analysis Service
 * Combines Yahoo Finance earnings data with SEC filings
 */

import { nullIfUnknownSymbol } from './market/client.js';
import { getQuoteSummary } from './market/quoteSummary.js';
import { getNumber, getOperatingIncome, getRevenue, getStatements, isRevenueHidden, type StatementRow } from './market/statements.js';
import { formatLargeMoney, formatMoney, formatPercentValue, formatRatio, majorCurrency } from '../utils/format.js';
import { complete } from '../ai/client.js';
import { AIProviderError } from '../ai/errors.js';
import { extractJson } from '../ai/json.js';
import { buildEarningsPrompt } from '../ai/promptLibrary.js';
import {
  getRecentFilings,
  getFilingText,
  extractKeySections,
  FORM_8K_ITEMS,
  getCompanyInfo,
  type SECFiling,
  type FilingSection,
  type CompanyInfo,
} from './sec.js';
import { getCompanyProfile, type CompanyProfile } from './market.js';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface QuarterlyMetric {
  actual: number | null;
  consensus: number | null;
  diff: number | null;      // Percentage difference
  comment: string | null;   // Beat/Miss/In-line
}

export interface QuarterlyResults {
  quarter: string;          // Month the quarter ended, e.g. "Sep 2026"
  endDate: Date;

  // Core Financials
  revenue: QuarterlyMetric;
  operatingIncome: QuarterlyMetric;
  /** Without special charges, as the reported figure is missing */
  isOperatingIncomeAdjusted: boolean;
  operatingMargin: QuarterlyMetric;
  /** Earnings per share without one-off items, the kind analysts estimate; not the reported figure */
  eps: QuarterlyMetric;
  netIncome: QuarterlyMetric;
}

export interface KPIMetric {
  name: string;
  actual: number | string | null;
  consensus: number | string | null;
  diff: number | null;
  comment: string | null;
  unit: string;             // e.g., "%", "$B", "M users"
}

export interface GuidanceMetric {
  metric: string;
  current: number | string | null;
  guidance: number | string | null;
  priorGuidance: number | string | null;
  change: string | null;    // Raised/Lowered/Maintained
  unit: string;
}

export interface EarningsEstimates {
  currentQuarterEps: number | null;
  currentYearEps: number | null;
  nextQuarterEps: number | null;
  nextYearEps: number | null;
  currentQuarterRevenue: number | null;
  currentYearRevenue: number | null;
  numberOfAnalysts: number | null;
  currentQuarterEpsGrowth: number | null;
}

export interface EarningsReport {
  symbol: string;
  companyName: string;
  generatedAt: Date;

  // Company Info
  profile: CompanyProfile | null;
  secInfo: CompanyInfo | null;

  // Earnings Data
  nextEarningsDate: Date | null;
  quarterlyResults: QuarterlyResults[];
  isRevenueHidden: boolean;
  estimates: EarningsEstimates;
  /** Currency of earnings per share, which can differ from the price and the statements */
  epsCurrency: string;

  // KPIs
  kpis: KPIMetric[];

  // Guidance
  guidance: GuidanceMetric[];

  // Beat/Miss Analysis, null when there are no earnings per share to compare
  beatRate: number | null;
  consecutiveBeats: number | null;

  // SEC Filings
  recentFilings: SECFiling[];
  latestEarningsRelease: SECFiling | null;
  keySections: FilingSection[];
  recent8KItems: string[];

  // AI Analysis
  earningsSummary: string;
  performanceTrend: string;
  guidanceAnalysis: string;
  keyTakeaways: string[];
  outlook: string;
}

interface EarningsAnalysisResponse {
  earningsSummary: string;
  performanceTrend: string;
  guidanceAnalysis: string;
  keyTakeaways: string[];
  outlook: string;
  kpis: KPIMetric[];
  guidance: GuidanceMetric[];
}

function isEarningsAnalysisResponse(obj: unknown): obj is EarningsAnalysisResponse {
  if (typeof obj !== 'object' || obj === null) return false;
  const o = obj as Record<string, unknown>;
  return (
    typeof o.earningsSummary === 'string' &&
    typeof o.performanceTrend === 'string' &&
    typeof o.guidanceAnalysis === 'string' &&
    Array.isArray(o.keyTakeaways) &&
    typeof o.outlook === 'string' &&
    Array.isArray(o.kpis) &&
    Array.isArray(o.guidance)
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Earnings Data Fetching
// ═══════════════════════════════════════════════════════════════════════════

const DAY_MS = 24 * 60 * 60 * 1000;

function getQuarterLabel(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Report dates can differ by a few days between Yahoo's two sources */
function isSameQuarter(a: Date, b: Date): boolean {
  return Math.abs(a.getTime() - b.getTime()) < 45 * DAY_MS;
}

function calculateDiff(actual: number | null, consensus: number | null): number | null {
  if (actual === null || consensus === null || consensus === 0) return null;
  return ((actual - consensus) / Math.abs(consensus)) * 100;
}

function getComment(diff: number | null): string | null {
  if (diff === null) return null;
  if (diff > 2) return 'Beat';
  if (diff < -2) return 'Miss';
  return 'In-line';
}

const NOT_PUBLISHED: QuarterlyMetric = { actual: null, consensus: null, diff: null, comment: null };

type EpsQuarter = { quarter: Date | null; epsActual: number | null; epsEstimate: number | null };

/**
 * Every known quarter, newest first. Earnings per share arrive weeks before the full
 * statements, so a quarter may come from either source.
 */
export function mergeQuarters(statements: StatementRow[], epsHistory: EpsQuarter[]): QuarterlyResults[] {
  const reported = epsHistory.filter(eps => eps.quarter && eps.epsActual !== null);
  const statementDates = statements.map(row => row.endDate);
  const epsOnlyDates = reported
    .flatMap(eps => eps.quarter ?? [])
    .filter(quarter => !statementDates.some(date => isSameQuarter(date, quarter)));

  return [...statementDates, ...epsOnlyDates]
    .sort((a, b) => b.getTime() - a.getTime())
    .map(endDate => {
      const statement = statements.find(row => row.endDate === endDate);
      const eps = reported.find(({ quarter }) => quarter && isSameQuarter(quarter, endDate));
      const epsDiff = calculateDiff(eps?.epsActual ?? null, eps?.epsEstimate ?? null);

      const revenue = statement ? getRevenue(statement) : null;
      const { amount: operatingIncome, isAdjusted: isOperatingIncomeAdjusted } =
        statement ? getOperatingIncome(statement) : { amount: null, isAdjusted: false };

      return {
        quarter: getQuarterLabel(endDate),
        endDate,
        // Yahoo has no past estimates for anything but earnings per share
        revenue: { ...NOT_PUBLISHED, actual: revenue },
        operatingIncome: { ...NOT_PUBLISHED, actual: operatingIncome },
        isOperatingIncomeAdjusted,
        operatingMargin: {
          ...NOT_PUBLISHED,
          actual: revenue && operatingIncome !== null ? (operatingIncome / revenue) * 100 : null,
        },
        eps: {
          actual: eps?.epsActual ?? null,
          consensus: eps?.epsEstimate ?? null,
          diff: epsDiff,
          comment: getComment(epsDiff),
        },
        netIncome: { ...NOT_PUBLISHED, actual: statement ? getNumber(statement, 'netIncome') : null },
      };
    });
}

/** The same quarter of the year before the newest one */
export function findYearAgoQuarter([latest, ...earlier]: QuarterlyResults[]): QuarterlyResults | null {
  if (!latest) return null;
  const yearAgo = new Date(latest.endDate.getTime() - 365 * DAY_MS);
  return earlier.find(({ endDate }) => isSameQuarter(endDate, yearAgo)) ?? null;
}

async function getEarningsData(symbol: string): Promise<{
  quarterlyResults: QuarterlyResults[];
  yearAgoQuarter: QuarterlyResults | null;
  isRevenueHidden: boolean;
  estimates: EarningsEstimates;
  nextEarningsDate: Date | null;
  epsCurrency: string | null;
}> {
  const [summary, statements] = await Promise.all([
    getQuoteSummary(symbol, ['earningsHistory', 'earningsTrend', 'calendarEvents'])
      .catch(nullIfUnknownSymbol),
    getStatements(symbol, 'quarterly', 2).catch(() => []),
  ]);

  const epsHistory = summary?.earningsHistory?.history ?? [];
  const trend = summary?.earningsTrend?.trend ?? [];
  const estimatesFor = (period: string): (typeof trend)[number] | undefined => trend.find(t => t.period === period);

  const estimates: EarningsEstimates = {
    currentQuarterEps: estimatesFor('0q')?.earningsEstimate?.avg ?? null,
    currentYearEps: estimatesFor('0y')?.earningsEstimate?.avg ?? null,
    nextQuarterEps: estimatesFor('+1q')?.earningsEstimate?.avg ?? null,
    nextYearEps: estimatesFor('+1y')?.earningsEstimate?.avg ?? null,
    currentQuarterRevenue: estimatesFor('0q')?.revenueEstimate?.avg ?? null,
    currentYearRevenue: estimatesFor('0y')?.revenueEstimate?.avg ?? null,
    numberOfAnalysts: estimatesFor('0q')?.earningsEstimate?.numberOfAnalysts ?? null,
    currentQuarterEpsGrowth: estimatesFor('0q')?.growth ?? null,
  };

  // Yahoo keeps the last date until the company sets a new one
  const earningsDate = summary?.calendarEvents?.earnings?.earningsDate?.[0];
  const isUpcoming = earningsDate !== undefined && earningsDate.getTime() > Date.now() - DAY_MS;

  const quarters = mergeQuarters(statements, epsHistory);
  return {
    quarterlyResults: quarters.slice(0, 4),
    yearAgoQuarter: findYearAgoQuarter(quarters),
    isRevenueHidden: isRevenueHidden(statements),
    estimates,
    nextEarningsDate: isUpcoming ? earningsDate : null,
    epsCurrency: epsHistory[0]?.currency ?? null,
  };
}

export function analyzeBeatsAndMisses(results: QuarterlyResults[]): {
  beatRate: number | null;
  consecutiveBeats: number | null;
} {
  const withEps = results.filter(r => r.eps.actual !== null && r.eps.consensus !== null);

  if (withEps.length === 0) {
    return { beatRate: null, consecutiveBeats: null };
  }

  const beats = withEps.filter(r => r.eps.comment === 'Beat');
  const beatRate = (beats.length / withEps.length) * 100;

  // Count consecutive beats from most recent
  let consecutiveBeats = 0;
  for (const r of withEps) {
    if (r.eps.comment === 'Beat') {
      consecutiveBeats++;
    } else {
      break;
    }
  }

  return { beatRate, consecutiveBeats };
}

// ═══════════════════════════════════════════════════════════════════════════
// AI Analysis Generation
// ═══════════════════════════════════════════════════════════════════════════

async function generateEarningsAnalysis(
  symbol: string,
  companyName: string,
  profile: CompanyProfile | null,
  quarterlyResults: QuarterlyResults[],
  yearAgoQuarter: QuarterlyResults | null,
  estimates: EarningsEstimates,
  epsCurrency: string,
  beatRate: number | null,
  filings: SECFiling[],
  keySections: FilingSection[],
): Promise<{
  earningsSummary: string;
  performanceTrend: string;
  guidanceAnalysis: string;
  keyTakeaways: string[];
  outlook: string;
  kpis: KPIMetric[];
  guidance: GuidanceMetric[];
}> {
  // Format earnings data for prompt
  const total = (value: number | null): string => formatLargeMoney(value, profile?.financialCurrency);
  const eps = (value: number | null): string => (value !== null ? formatMoney(value, epsCurrency) : 'N/A');

  const describeQuarter = (q: QuarterlyResults): string => `
Quarter ended ${q.quarter}:
- Revenue: ${total(q.revenue.actual)}
- Operating Income${q.isOperatingIncomeAdjusted ? ' (before special charges)' : ''}: ${total(q.operatingIncome.actual)}
- Operating Margin${q.isOperatingIncomeAdjusted ? ' (before special charges)' : ''}: ${formatPercentValue(q.operatingMargin.actual, false)}
- Net Income: ${total(q.netIncome.actual)}`;

  const earningsData = `COMPANY PROFILE:
${profile ? `
- Price: ${formatMoney(profile.price, profile.currency)} (${formatPercentValue(profile.changePercent)})
- Market Cap: ${formatLargeMoney(profile.marketCap, profile.currency)}
- P/E: ${formatRatio(profile.peRatio)}
- Revenue TTM: ${total(profile.revenue)}
- Operating Margin${profile.isOperatingMarginAdjusted ? ' (before special charges)' : ''}: ${formatPercentValue(profile.operatingMargin, false)}
- Profit Margin: ${formatPercentValue(profile.profitMargin, false)}
` : 'Not available'}

QUARTERLY RESULTS (newest first):
${quarterlyResults.map(q => `${describeQuarter(q)}
- Adjusted EPS: ${eps(q.eps.actual)} vs Est ${eps(q.eps.consensus)} (${q.eps.comment ?? 'N/A'})`).join('\n')}

A YEAR EARLIER (the only quarter to compare the newest one with year over year):
${yearAgoQuarter ? describeQuarter(yearAgoQuarter) : 'Not available, so make no year-over-year comparison.'}

ADJUSTED EPS leaves out one-off items and can differ widely from net income. Always call it "adjusted EPS", also in the KPIs, and if net income tells another story, say so.

TRACK RECORD: ${beatRate !== null ? `adjusted EPS beat the estimate in ${beatRate.toFixed(0)}% of these quarters` : 'N/A'}

FORWARD ESTIMATES (adjusted EPS):
- Current Q EPS: ${eps(estimates.currentQuarterEps)}
- Current Y EPS: ${eps(estimates.currentYearEps)}
- Current Q Rev: ${total(estimates.currentQuarterRevenue)}
- Current Q EPS Growth (vs a year ago): ${formatPercentValue(estimates.currentQuarterEpsGrowth !== null ? estimates.currentQuarterEpsGrowth * 100 : null)}

SEC FILINGS:
${filings.slice(0, 5).map(f => `- ${f.form} (${f.filingDate}): ${f.description}`).join('\n')}

${keySections.length > 0 ? `FILING EXCERPTS:\n${keySections.map(s => `${s.title}: ${s.content.substring(0, 300)}...`).join('\n')}` : ''}`;

  const prompt = buildEarningsPrompt(symbol, companyName, earningsData);

  try {
    const response = await complete(
      {
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 2000,
        temperature: 0.3,
      },
      'research'
    );

    if (!response.content) throw new Error('No response');

    const result = extractJson<EarningsAnalysisResponse>(response.content, isEarningsAnalysisResponse);
    if (!result.success || !result.data) throw new Error('Invalid response format');

    return {
      earningsSummary: result.data.earningsSummary,
      performanceTrend: result.data.performanceTrend,
      guidanceAnalysis: result.data.guidanceAnalysis,
      keyTakeaways: result.data.keyTakeaways,
      outlook: result.data.outlook,
      kpis: result.data.kpis,
      guidance: result.data.guidance,
    };
  } catch (error) {
    // Say why once; the report leaves out sections with no text
    return {
      earningsSummary: error instanceof AIProviderError ? error.message : 'Unable to generate analysis',
      performanceTrend: '',
      guidanceAnalysis: '',
      keyTakeaways: [],
      outlook: '',
      kpis: [],
      guidance: [],
    };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Earnings Report Generator
// ═══════════════════════════════════════════════════════════════════════════

export async function generateEarningsReport(symbol: string): Promise<EarningsReport | null> {
  const upperSymbol = symbol.toUpperCase();

  try {
    // Fetch all data in parallel; without the SEC there is still a report from Yahoo's numbers
    const [profile, secInfo, earningsData, filings] = await Promise.all([
      getCompanyProfile(upperSymbol),
      getCompanyInfo(upperSymbol).catch(() => null),
      getEarningsData(upperSymbol),
      getRecentFilings(upperSymbol).catch(() => []),
    ]);

    if (!profile && !secInfo) {
      return null;
    }

    const epsCurrency = earningsData.epsCurrency ?? majorCurrency(profile?.currency ?? 'USD');

    // Analyze beat/miss patterns
    const { beatRate, consecutiveBeats } = analyzeBeatsAndMisses(earningsData.quarterlyResults);

    // Find the latest earnings release, or else the latest 8-K, and extract key sections
    const latest8K = filings.find(f => f.items?.includes('2.02')) ?? filings.find(f => f.form === '8-K');
    const recent8KItems = (latest8K?.items ?? []).map(item => `${item}: ${FORM_8K_ITEMS[item] ?? 'Other'}`);
    let keySections: FilingSection[] = [];

    if (latest8K) {
      const filingText = await getFilingText(latest8K, 30000);
      if (filingText) {
        keySections = extractKeySections(filingText);
      }
    }

    // Also try to get sections from latest 10-Q
    const latest10Q = filings.find(f => f.form === '10-Q');
    if (latest10Q && keySections.length < 3) {
      const filingText = await getFilingText(latest10Q, 30000);
      if (filingText) {
        const tenQSections = extractKeySections(filingText);
        keySections = [...keySections, ...tenQSections].slice(0, 5);
      }
    }

    // Generate AI analysis
    const analysis = await generateEarningsAnalysis(
      upperSymbol,
      profile?.name ?? secInfo?.name ?? upperSymbol,
      profile,
      earningsData.quarterlyResults,
      earningsData.yearAgoQuarter,
      earningsData.estimates,
      epsCurrency,
      beatRate,
      filings,
      keySections,
    );

    return {
      symbol: upperSymbol,
      companyName: profile?.name ?? secInfo?.name ?? upperSymbol,
      generatedAt: new Date(),
      profile,
      secInfo,
      nextEarningsDate: earningsData.nextEarningsDate,
      quarterlyResults: earningsData.quarterlyResults,
      isRevenueHidden: earningsData.isRevenueHidden,
      estimates: earningsData.estimates,
      epsCurrency,
      kpis: analysis.kpis,
      guidance: analysis.guidance,
      beatRate,
      consecutiveBeats,
      recentFilings: filings,
      latestEarningsRelease: latest8K ?? null,
      keySections,
      recent8KItems,
      earningsSummary: analysis.earningsSummary,
      performanceTrend: analysis.performanceTrend,
      guidanceAnalysis: analysis.guidanceAnalysis,
      keyTakeaways: analysis.keyTakeaways,
      outlook: analysis.outlook,
    };
  } catch (error) {
    return nullIfUnknownSymbol(error);
  }
}
