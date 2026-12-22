import { nullIfUnknownSymbol } from './market/client.js';
import { getQuoteSummary } from './market/quoteSummary.js';
import { complete } from '../ai/client.js';
import { extractJson } from '../ai/json.js';
import { buildResearchPrompt } from '../ai/promptLibrary.js';
import { AIProviderError } from '../ai/errors.js';
import { formatEventDate, formatLargeMoney, formatMoney, formatPercentValue, formatRatio, majorCurrency } from '../utils/format.js';
import { getCompanyProfile, type CompanyProfile } from './market.js';

// ═══════════════════════════════════════════════════════════════════════════
// Extended Data Types
// ═══════════════════════════════════════════════════════════════════════════

export interface EarningsEvent {
  date: Date;
  quarter: string;
  epsEstimate: number | null;
  epsActual: number | null;
  revenueEstimate: number | null;
  revenueActual: number | null;
  /** In percent */
  surprise: number | null;
}

export interface AnalystTrend {
  period: string;
  strongBuy: number;
  buy: number;
  hold: number;
  sell: number;
  strongSell: number;
}

export interface UpgradeDowngrade {
  date: Date;
  firm: string;
  toGrade: string;
  fromGrade: string;
  action: string;
}

export interface InsiderHolder {
  name: string;
  relation: string;
  shares: number;
  percentHeld: number | null;
}

export interface ExtendedCompanyData {
  profile: CompanyProfile;
  earningsHistory: EarningsEvent[];
  earningsDate: Date | null;
  analystTrends: AnalystTrend[];
  recentUpgrades: UpgradeDowngrade[];
  insiders: InsiderHolder[];
  institutionalOwnership: number | null;
  insiderOwnership: number | null;
}

export interface ResearchReport {
  symbol: string;
  companyName: string;
  generatedAt: Date;

  // Sections
  executiveSummary: string;
  businessOverview: string;
  keySegments: string[];
  competitivePosition: string;
  financialHighlights: string;
  catalysts: string[];
  risks: string[];
  bullCase: string;
  bearCase: string;
  conclusion: string;

  // Raw data for display
  data: ExtendedCompanyData;
}

interface ResearchReportResponse {
  executiveSummary: string;
  businessOverview: string;
  keySegments: string[];
  competitivePosition: string;
  financialHighlights: string;
  catalysts: string[];
  risks: string[];
  bullCase: string;
  bearCase: string;
  conclusion: string;
}

function isResearchReportResponse(obj: unknown): obj is ResearchReportResponse {
  if (typeof obj !== 'object' || obj === null) return false;
  const o = obj as Record<string, unknown>;
  return (
    typeof o.executiveSummary === 'string' &&
    typeof o.businessOverview === 'string' &&
    Array.isArray(o.keySegments) &&
    typeof o.competitivePosition === 'string' &&
    typeof o.financialHighlights === 'string' &&
    Array.isArray(o.catalysts) &&
    Array.isArray(o.risks) &&
    typeof o.bullCase === 'string' &&
    typeof o.bearCase === 'string' &&
    typeof o.conclusion === 'string'
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Data Fetching
// ═══════════════════════════════════════════════════════════════════════════

export async function getExtendedCompanyData(symbol: string): Promise<ExtendedCompanyData | null> {
  try {
    // Get basic profile first
    const profile = await getCompanyProfile(symbol);
    if (!profile) return null;

    // Fetch extended data
    const result = await getQuoteSummary(symbol, [
      'earningsHistory',
      'earningsTrend',
      'recommendationTrend',
      'upgradeDowngradeHistory',
      'insiderHolders',
      'institutionOwnership',
      'majorHoldersBreakdown',
      'calendarEvents',
    ]);

    // Parse earnings history
    const earningsHistory: EarningsEvent[] = [];
    if (result.earningsHistory?.history) {
      for (const e of result.earningsHistory.history) {
        earningsHistory.push({
          date: e.quarter ? new Date(e.quarter) : new Date(),
          quarter: e.quarter?.toISOString().slice(0, 7) ?? 'N/A',
          epsEstimate: e.epsEstimate ?? null,
          epsActual: e.epsActual ?? null,
          revenueEstimate: null,
          revenueActual: null,
          surprise: e.surprisePercent != null ? e.surprisePercent * 100 : null, // Yahoo sends a fraction
        });
      }
    }

    // Parse analyst trends
    const analystTrends: AnalystTrend[] = [];
    if (result.recommendationTrend?.trend) {
      for (const t of result.recommendationTrend.trend) {
        analystTrends.push({
          period: t.period ?? 'N/A',
          strongBuy: t.strongBuy ?? 0,
          buy: t.buy ?? 0,
          hold: t.hold ?? 0,
          sell: t.sell ?? 0,
          strongSell: t.strongSell ?? 0,
        });
      }
    }

    // Parse upgrades/downgrades
    const recentUpgrades: UpgradeDowngrade[] = [];
    if (result.upgradeDowngradeHistory?.history) {
      const recent = result.upgradeDowngradeHistory.history.slice(0, 5);
      for (const u of recent) {
        recentUpgrades.push({
          date: new Date(u.epochGradeDate),
          firm: u.firm ?? 'Unknown',
          toGrade: u.toGrade ?? 'N/A',
          fromGrade: u.fromGrade ?? 'N/A',
          action: u.action ?? 'N/A',
        });
      }
    }

    // Parse insider holders
    const insiders: InsiderHolder[] = [];
    if (result.insiderHolders?.holders) {
      for (const h of result.insiderHolders.holders.slice(0, 5)) {
        insiders.push({
          name: h.name ?? 'Unknown',
          relation: h.relation ?? 'N/A',
          shares: h.positionDirect ?? 0,
          percentHeld: null,
        });
      }
    }

    // Get ownership percentages
    const majorHolders = result.majorHoldersBreakdown;
    const institutionalOwnership = majorHolders?.institutionsPercentHeld ?? null;
    const insiderOwnership = majorHolders?.insidersPercentHeld ?? null;

    // Get next earnings date
    let earningsDate: Date | null = null;
    if (result.calendarEvents?.earnings?.earningsDate) {
      const dates = result.calendarEvents.earnings.earningsDate;
      if (dates.length > 0) {
        earningsDate = new Date(dates[0]);
      }
    }

    return {
      profile,
      earningsHistory,
      earningsDate,
      analystTrends,
      recentUpgrades,
      insiders,
      institutionalOwnership,
      insiderOwnership,
    };
  } catch (error) {
    return nullIfUnknownSymbol(error);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// AI Report Generation
// ═══════════════════════════════════════════════════════════════════════════

function formatDataForPrompt(data: ExtendedCompanyData): string {
  const p = data.profile;

  const price = (value: number | null): string => (value !== null ? formatMoney(value, p.currency) : 'N/A');
  const total = (value: number | null): string => formatLargeMoney(value, p.financialCurrency);
  const percent = (value: number | null): string => formatPercentValue(value, false);

  const financials = `
Revenue: ${total(p.revenue)}
Revenue Growth (latest quarter vs a year earlier): ${percent(p.revenueGrowth)}
Gross Margin: ${percent(p.grossMargin)}
Operating Margin${p.isOperatingMarginAdjusted ? ' (before special charges)' : ''}: ${percent(p.operatingMargin)}
Net Margin: ${percent(p.profitMargin)}
EBITDA: ${total(p.ebitda)}
Operating Cash Flow: ${total(p.operatingCashFlow)}
Free Cash Flow: ${total(p.freeCashFlow)}
EPS: ${p.eps !== null ? formatMoney(p.eps, majorCurrency(p.currency)) : 'N/A'}
`;

  const valuation = `
Market Cap: ${formatLargeMoney(p.marketCap, p.currency)}
Enterprise Value: ${formatLargeMoney(p.enterpriseValue, p.currency)}
P/E Ratio: ${formatRatio(p.peRatio)}
Forward P/E: ${formatRatio(p.forwardPE)}
PEG Ratio: ${formatRatio(p.pegRatio)}
P/S Ratio: ${formatRatio(p.priceToSales)}
EV/EBITDA: ${formatRatio(p.evToEbitda)}
`;

  const balance = `
Total Cash: ${total(p.totalCash)}
Total Debt: ${total(p.totalDebt)}
Debt/Equity: ${formatRatio(p.debtToEquity)}
Current Ratio: ${formatRatio(p.currentRatio)}
Dividend Yield: ${percent(p.dividendYield)}
Payout Ratio: ${percent(p.payoutRatio)}
`;

  const earnings = data.earningsHistory.length > 0
    ? data.earningsHistory.slice(0, 4).map(e =>
        `${e.quarter}: adjusted EPS ${e.epsActual?.toFixed(2) ?? 'N/A'} vs est ${e.epsEstimate?.toFixed(2) ?? 'N/A'}`
      ).join('\n')
    : 'No earnings history available';

  const analysts = data.analystTrends.length > 0
    ? `Current: ${data.analystTrends[0].strongBuy} Strong Buy, ${data.analystTrends[0].buy} Buy, ${data.analystTrends[0].hold} Hold, ${data.analystTrends[0].sell} Sell`
    : 'No analyst data';

  const upgrades = data.recentUpgrades.length > 0
    ? data.recentUpgrades.map(u => `${u.firm}: ${u.action} (${u.fromGrade} → ${u.toGrade})`).join('\n')
    : 'No recent upgrades/downgrades';

  const nextEarnings = data.earningsDate
    ? formatEventDate(data.earningsDate, { year: 'numeric' })
    : 'Not scheduled';

  return `
COMPANY: ${p.name} (${p.symbol})
SECTOR: ${p.sector}
INDUSTRY: ${p.industry}
EMPLOYEES: ${p.employees?.toLocaleString() ?? 'N/A'}

DESCRIPTION:
${p.description}

CURRENT PRICE: ${price(p.price)} (${formatPercentValue(p.changePercent)} in the latest session)
52-WEEK RANGE: ${price(p.low52w)} - ${price(p.high52w)}

FINANCIALS (TTM):
${financials}

VALUATION:
${valuation}

BALANCE SHEET:
${balance}

RECENT EARNINGS:
${earnings}

NEXT EARNINGS DATE: ${nextEarnings}

ANALYST RATINGS:
${analysts}
Target Price: ${price(p.targetPrice)} (Range: ${price(p.targetLow)} - ${price(p.targetHigh)})
Recommendation: ${p.recommendationKey?.toUpperCase() ?? 'N/A'}

RECENT ANALYST ACTIONS:
${upgrades}

OWNERSHIP:
Institutional: ${data.institutionalOwnership ? `${(data.institutionalOwnership * 100).toFixed(1)}%` : 'N/A'}
Insider: ${data.insiderOwnership ? `${(data.insiderOwnership * 100).toFixed(1)}%` : 'N/A'}
`;
}

export async function generateResearchReport(symbol: string): Promise<ResearchReport | null> {
  // Fetch extended data
  const data = await getExtendedCompanyData(symbol);
  if (!data) return null;

  const dataContext = formatDataForPrompt(data);
  const prompt = buildResearchPrompt(dataContext);

  const response = await complete(
    {
      messages: [{ role: 'user', content: prompt }],
      maxTokens: 2000,
      temperature: 0.3,
    },
    'research'
  );

  const result = extractJson<ResearchReportResponse>(response.content ?? '', isResearchReportResponse);
  if (!result.success || !result.data) throw new AIProviderError("The AI's answer couldn't be read. Try again.");

  return {
    symbol: data.profile.symbol,
    companyName: data.profile.name,
    generatedAt: new Date(),
    executiveSummary: result.data.executiveSummary,
    businessOverview: result.data.businessOverview,
    keySegments: result.data.keySegments,
    competitivePosition: result.data.competitivePosition,
    financialHighlights: result.data.financialHighlights,
    catalysts: result.data.catalysts,
    risks: result.data.risks,
    bullCase: result.data.bullCase,
    bearCase: result.data.bearCase,
    conclusion: result.data.conclusion,
    data,
  };
}
