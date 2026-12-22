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

export type TrailingCashFlow = {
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
 * Cash flow over the last four quarters. Yahoo's own summary figure for free cash flow is
 * something else: 3B for Microsoft in a year when it was 60B.
 */
export async function getTrailingCashFlow(symbol: string): Promise<TrailingCashFlow> {
  const cacheKey = `trailing-cash-flow:${symbol}`;
  const cached = getCached<TrailingCashFlow>(cacheKey);
  if (cached) return cached;

  try {
    const [latest] = await getStatements(symbol, 'trailing', 2);
    const spending = latest ? getNumber(latest, 'capitalExpenditure') : null;
    const cashFlow = {
      operatingCashFlow: latest ? getNumber(latest, 'operatingCashFlow') : null,
      capitalExpenditures: spending !== null ? -spending : null,
      freeCashFlow: latest ? getFreeCashFlow(latest) : null,
    };
    setCache(cacheKey, cashFlow, CACHE_TTL.fundamentals);
    return cashFlow;
  } catch {
    return { operatingCashFlow: null, capitalExpenditures: null, freeCashFlow: null };
  }
}
