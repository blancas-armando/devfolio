/**
 * Company statements from Yahoo: one row per period, newest first
 */

import { CACHE_TTL } from '../../constants/index.js';
import { getCached, setCache, yahooFinance } from './client.js';

export type StatementType = 'annual' | 'quarterly' | 'trailing';

export type StatementRow = {
  /** Last day of the period */
  endDate: Date;
  data: Record<string, unknown>;
};

export type TrailingResults = {
  /** In percent */
  operatingMargin: number | null;
  /** The margin leaves out special charges, as the reported figure is missing */
  isOperatingMarginAdjusted: boolean;
  operatingCashFlow: number | null;
  /** Money spent on equipment and buildings, as a positive number */
  capitalExpenditures: number | null;
  freeCashFlow: number | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Yahoo also sends periods with little more than a date in them */
const CORE_FIELDS = ['totalRevenue', 'operatingRevenue', 'netIncome', 'totalAssets'];

export function getNumber(row: StatementRow, ...fields: string[]): number | null {
  for (const field of fields) {
    const value = row.data[field];
    if (typeof value === 'number') return value;
  }
  return null;
}

/**
 * Yahoo's operatingRevenue differs from the reported total for many companies: 57B for Delta in a year
 * of 72B. Cost of revenue plus gross profit gives the total. Banks and insurers have neither of those
 * nor operating income, and their figure can be far off, so they get none.
 */
export function getRevenue(row: StatementRow): number | null {
  const total = getNumber(row, 'totalRevenue');
  if (total !== null) return total;

  const cost = getNumber(row, 'costOfRevenue');
  const grossProfit = getNumber(row, 'grossProfit');
  if (cost !== null && grossProfit !== null) return cost + grossProfit;
  return getNumber(row, 'operatingIncome') !== null ? getNumber(row, 'operatingRevenue') : null;
}

/** Whether there is a revenue figure that getRevenue doesn't trust */
export function isRevenueHidden(rows: StatementRow[]): boolean {
  return rows.some(row => getRevenue(row) === null && getNumber(row, 'operatingRevenue') !== null);
}

/** What a company reported, or Yahoo's own version without special charges when that is all there is */
export type ReportedAmount = { amount: number | null; isAdjusted: boolean };

function preferReported(row: StatementRow, reported: string, adjusted: string): ReportedAmount {
  const amount = getNumber(row, reported);
  if (amount !== null) return { amount, isAdjusted: false };
  const fallback = getNumber(row, adjusted);
  return { amount: fallback, isAdjusted: fallback !== null };
}

export const getOperatingIncome = (row: StatementRow): ReportedAmount =>
  preferReported(row, 'totalOperatingIncomeAsReported', 'operatingIncome');

export const getEbitda = (row: StatementRow): ReportedAmount => preferReported(row, 'EBITDA', 'normalizedEBITDA');

/** Operating cash flow minus capital expenditure, which Yahoo sends as a negative number */
export function getFreeCashFlow(row: StatementRow): number | null {
  const operating = getNumber(row, 'operatingCashFlow');
  const spending = getNumber(row, 'capitalExpenditure');
  return operating !== null && spending !== null ? operating + spending : null;
}

export async function getStatements(symbol: string, type: StatementType, years: number): Promise<StatementRow[]> {
  const items = await yahooFinance.fundamentalsTimeSeries(
    symbol,
    { period1: new Date(Date.now() - years * 365 * DAY_MS), type, module: 'all' },
    { validateResult: false } // Quarterly data often fails the library's strict checks
  );

  const rows = new Map<number, StatementRow>();
  for (const { date, ...data } of items as unknown as Array<Record<string, unknown> & { date: Date | number }>) {
    // Without the checks, some dates stay as seconds
    const endDate = date instanceof Date ? date : new Date(date * 1000);
    const known = rows.get(endDate.getTime())?.data;
    rows.set(endDate.getTime(), { endDate, data: { ...known, ...data } });
  }

  return [...rows.values()]
    .filter(row => getNumber(row, ...CORE_FIELDS) !== null)
    .sort((a, b) => b.endDate.getTime() - a.endDate.getTime());
}

/**
 * Results over the last four quarters. Yahoo's own summary figures are something else: a free cash
 * flow of 3B for Microsoft in a year when it was 60B, and an operating margin without special charges.
 */
export async function getTrailingResults(symbol: string): Promise<TrailingResults> {
  const cacheKey = `trailing-results:${symbol}`;
  const cached = getCached<TrailingResults>(cacheKey);
  if (cached) return cached;

  try {
    const [latest] = await getStatements(symbol, 'trailing', 2);
    const spending = latest ? getNumber(latest, 'capitalExpenditure') : null;
    const revenue = latest ? getRevenue(latest) : null;
    const operatingIncome = latest ? getOperatingIncome(latest) : { amount: null, isAdjusted: false };
    const results = {
      operatingMargin: revenue && operatingIncome.amount !== null ? (operatingIncome.amount / revenue) * 100 : null,
      isOperatingMarginAdjusted: operatingIncome.isAdjusted,
      operatingCashFlow: latest ? getNumber(latest, 'operatingCashFlow') : null,
      capitalExpenditures: spending !== null ? -spending : null,
      freeCashFlow: latest ? getFreeCashFlow(latest) : null,
    };
    setCache(cacheKey, results, CACHE_TTL.fundamentals);
    return results;
  } catch {
    return { operatingMargin: null, isOperatingMarginAdjusted: false, operatingCashFlow: null, capitalExpenditures: null, freeCashFlow: null };
  }
}
