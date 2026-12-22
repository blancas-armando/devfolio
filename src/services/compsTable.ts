/**
 * The comps table: which figures it holds, how they read, and how the company compares with its peers
 */

import { median, type Comps } from './comps.js';
import type { CompanyProfile } from './market.js';
import { currencySymbol, majorCurrency } from '../utils/format.js';

export type Column = {
  label: string;
  width: number;
  value: (company: CompanyProfile) => number | null;
  kind: 'money' | 'change' | 'multiple' | 'percent';
  /** Left out when the window is too narrow for the whole table */
  isExtra?: boolean;
};

const MARKET_CAP: Column = { label: 'Mkt cap', width: 9, value: c => c.marketCap, kind: 'money' };
const YTD: Column = { label: 'YTD', width: 6, value: c => c.ytdReturn, kind: 'change', isExtra: true };
const ONE_YEAR: Column = { label: '1Y', width: 6, value: c => c.oneYearReturn, kind: 'change' };
const FORWARD_PE: Column = { label: 'Fwd P/E', width: 8, value: c => c.forwardPE, kind: 'multiple' };
const GROWTH: Column = { label: 'Growth', width: 7, value: c => c.revenueGrowth, kind: 'change' };

const COMPANY_COLUMNS: Column[] = [
  MARKET_CAP,
  { label: 'EV', width: 9, value: c => c.enterpriseValue, kind: 'money' },
  YTD,
  ONE_YEAR,
  { label: 'EV/Sales', width: 9, value: c => c.evToRevenue, kind: 'multiple', isExtra: true },
  { label: 'EV/EBITDA', width: 10, value: c => c.evToEbitda, kind: 'multiple' },
  FORWARD_PE,
  GROWTH,
  { label: 'EBITDA %', width: 9, value: c => c.ebitda !== null && c.revenue ? (c.ebitda / c.revenue) * 100 : null, kind: 'percent', isExtra: true },
];

/** Borrowing is the business of a bank, so EV and EBITDA say nothing about it */
const BANK_COLUMNS: Column[] = [
  MARKET_CAP,
  YTD,
  ONE_YEAR,
  { label: 'P/Book', width: 9, value: c => c.priceToBook, kind: 'multiple' },
  FORWARD_PE,
  GROWTH,
  { label: 'ROE', width: 7, value: c => c.returnOnEquity, kind: 'percent' },
  { label: 'Yield', width: 7, value: c => c.dividendYield, kind: 'percent' },
];

const isBank = ({ sector, evToEbitda, ebitda }: CompanyProfile): boolean =>
  sector === 'Financial Services' && evToEbitda === null && ebitda === null;

function formatSize(value: number, currency: string): string {
  const [amount, unit] = value >= 1e12 ? [value / 1e12, 'T'] : value >= 1e9 ? [value / 1e9, 'B'] : [value / 1e6, 'M'];
  return `${currencySymbol(majorCurrency(currency))}${amount.toFixed(amount < 10 ? 2 : amount < 100 ? 1 : 0)}${unit}`;
}

export function formatValue(value: number | null, kind: Column['kind'], currency = 'USD'): string {
  if (value === null) return '--';
  if (kind === 'money') return formatSize(value, currency);
  if (kind === 'multiple') return value > 0 ? `${value.toFixed(1)}x` : 'loss';
  const digits = kind === 'percent' ? 1 : 0;
  const rounded = Number(value.toFixed(digits)) || 0; // Never "-0"
  return `${kind === 'change' && rounded > 0 ? '+' : ''}${rounded.toFixed(digits)}%`;
}

export function peerMedian(column: Column, peers: CompanyProfile[]): number | null {
  // Sizes in different currencies have no middle value, and neither do the multiples of companies with a loss
  if (column.kind === 'money' && new Set(peers.map(peer => majorCurrency(peer.currency))).size > 1) return null;
  const values = peers.map(column.value).filter(value => value !== null);
  return median(column.kind === 'multiple' ? values.filter(value => value > 0) : values);
}

/** How far above or below its peers a multiple is, in percent */
export function differenceInPercent(column: Column, { target, peers }: Comps): number | null {
  const own = column.value(target);
  const middle = peerMedian(column, peers);
  return column.kind === 'multiple' && own !== null && own > 0 && middle ? (own / middle - 1) * 100 : null;
}

/** The table in one or two sentences */
export function summarize(comps: Comps, columns: Column[]): string {
  const { target, peers } = comps;
  const main = columns.find(column => ['EV/EBITDA', 'P/Book', 'Fwd P/E'].includes(column.label) && differenceInPercent(column, comps) !== null);
  if (!main) return '';

  const difference = Math.round(differenceInPercent(main, comps)!);
  const position = difference === 0 ? 'the same as' : `${Math.abs(difference)}% ${difference > 0 ? 'above' : 'below'}`;
  const growth = GROWTH.value(target);
  const peerGrowth = peerMedian(GROWTH, peers);
  return `${target.symbol} trades at ${formatValue(main.value(target), 'multiple')} ${main.label}, ${position} the peer median.`
    + (growth === null || peerGrowth === null ? '' : ` Revenue growth: ${formatValue(growth, 'change')}, against ${formatValue(peerGrowth, 'change')} for the peers.`);
}

/** The columns that say something about these companies; one without any figure is left out */
export function compsColumns({ target, peers }: Comps): Column[] {
  return (isBank(target) ? BANK_COLUMNS : COMPANY_COLUMNS)
    .filter(column => [target, ...peers].some(company => column.value(company) !== null));
}

/** The table for the AI, with the same figures the user sees */
export function describeComps(comps: Comps): object {
  const { target, peers } = comps;
  const columns = compsColumns(comps);
  const describe = (cell: (column: Column) => string): object => Object.fromEntries(columns.map(column => [column.label, cell(column)]));
  const describeCompany = (company: CompanyProfile): object =>
    ({ symbol: company.symbol, name: company.name, ...describe(({ value, kind }) => formatValue(value(company), kind, company.currency)) });

  return {
    company: describeCompany(target),
    peers: peers.map(describeCompany),
    peerMedian: describe(column => formatValue(peerMedian(column, peers), column.kind, peers[0]?.currency)),
    summary: summarize(comps, columns),
    note: 'Growth is revenue in the latest quarter against a year earlier. Returns leave out dividends.',
  };
}
