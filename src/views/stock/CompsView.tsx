/**
 * CompsView Component
 *
 * One row per company: size, returns, valuation and financials, with the middle value of the peers.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { median, type Comps } from '../../services/comps.js';
import type { CompanyProfile } from '../../services/market.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { WrappedText } from '../../components/output/WrappedText.js';
import { palette } from '../../design/tokens.js';
import { useWindowSize } from '../../design/useWindowSize.js';
import { currencySymbol, majorCurrency } from '../../utils/format.js';

type Column = {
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

const SYMBOL_WIDTH = 8;
const MIN_NAME_WIDTH = 15;
const MAX_NAME_WIDTH = 24;
/** Borders and the space inside them */
const PANEL_EDGES = 4;

/** "The Coca-Cola Company" as "Coca-Cola", to fit more of the name */
const shortName = (name: string): string =>
  name.replace(/^The /, '').replace(/,?(?: &)? (?:Inc|Incorporated|Corp|Corporation|Company|Co|plc|N\.?V|S\.?A|Limited|Ltd)\.?$/i, '');

function formatSize(value: number, currency: string): string {
  const [amount, unit] = value >= 1e12 ? [value / 1e12, 'T'] : value >= 1e9 ? [value / 1e9, 'B'] : [value / 1e6, 'M'];
  return `${currencySymbol(majorCurrency(currency))}${amount.toFixed(amount < 10 ? 2 : amount < 100 ? 1 : 0)}${unit}`;
}

function formatValue(value: number | null, kind: Column['kind'], currency = 'USD'): string {
  if (value === null) return '--';
  if (kind === 'money') return formatSize(value, currency);
  if (kind === 'multiple') return value > 0 ? `${value.toFixed(1)}x` : 'loss';
  const digits = kind === 'percent' ? 1 : 0;
  const rounded = Number(value.toFixed(digits)) || 0; // Never "-0"
  return `${kind === 'change' && rounded > 0 ? '+' : ''}${rounded.toFixed(digits)}%`;
}

function peerMedian(column: Column, peers: CompanyProfile[]): number | null {
  // Sizes in different currencies have no middle value, and neither do the multiples of companies with a loss
  if (column.kind === 'money' && new Set(peers.map(peer => majorCurrency(peer.currency))).size > 1) return null;
  const values = peers.map(column.value).filter(value => value !== null);
  return median(column.kind === 'multiple' ? values.filter(value => value > 0) : values);
}

/** How far above or below its peers a multiple is, in percent */
function differenceInPercent(column: Column, { target, peers }: Comps): number | null {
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

export function CompsView({ comps }: { comps: Comps }): React.ReactElement {
  const { columns: windowWidth } = useWindowSize();
  const { target, peers, isOwnChoice } = comps;

  const allColumns = isBank(target) ? BANK_COLUMNS : COMPANY_COLUMNS;
  const widthWithoutName = (list: Column[]): number => SYMBOL_WIDTH + list.reduce((sum, { width }) => sum + width, 0) + PANEL_EDGES;
  const wideTable = widthWithoutName(allColumns) + MIN_NAME_WIDTH;
  const isWide = windowWidth >= wideTable;
  const columns = isWide ? allColumns : allColumns.filter(({ isExtra }) => !isExtra);
  const nameWidth = Math.max(MIN_NAME_WIDTH, Math.min(MAX_NAME_WIDTH, windowWidth - widthWithoutName(columns)));

  const row = (name: string, symbol: string, cells: string[], color: string, bold = false): React.ReactElement => (
    <PanelRow key={name + symbol}>
      <InkBox width={nameWidth} flexShrink={0} paddingRight={1}><Text color={color} bold={bold} wrap="truncate-end">{name}</Text></InkBox>
      <InkBox width={SYMBOL_WIDTH} flexShrink={0}><Text color={color} bold={bold} wrap="truncate-end">{symbol}</Text></InkBox>
      {cells.map((cell, i) => (
        <InkBox key={i} width={columns[i].width} flexShrink={0} justifyContent="flex-end"><Text color={color} bold={bold}>{cell}</Text></InkBox>
      ))}
    </PanelRow>
  );
  const companyRow = (company: CompanyProfile, color: string, bold = false): React.ReactElement =>
    row(shortName(company.name), company.symbol, columns.map(({ value, kind }) => formatValue(value(company), kind, company.currency)), color, bold);

  const mixesCurrencies = (company: CompanyProfile): boolean => majorCurrency(company.currency) !== company.financialCurrency;
  const summary = summarize(comps, columns);
  const notes = [
    'Growth: revenue in the latest quarter against a year earlier.',
    isOwnChoice ? '' : `Peers: nearest in size in ${target.industry}. Choose your own: comps ${target.symbol} ${peers.slice(0, 2).map(peer => peer.symbol).join(' ')}`,
    [target, ...peers].some(mixesCurrencies) ? 'No EV or P/Book for companies that report in another currency than their share price.' : '',
    isWide ? '' : `A window ${wideTable} columns wide shows ${allColumns.filter(({ isExtra }) => isExtra).map(({ label }) => label).join(', ')} too.`,
  ].filter(Boolean);

  return (
    <Panel width={widthWithoutName(columns) + nameWidth} title={`Comps: ${target.symbol}`}>
      {row('', '', columns.map(({ label }) => label), palette.textTertiary)}
      {companyRow(target, palette.accent, true)}
      {peers.map(peer => companyRow(peer, palette.text))}
      <Section>
        {row('Peer median', '', columns.map(column => formatValue(peerMedian(column, peers), column.kind, peers[0]?.currency)), palette.textSecondary)}
        {row('Vs median', '', columns.map(column => {
          const difference = differenceInPercent(column, comps);
          return difference === null ? '' : formatValue(difference, 'change');
        }), palette.textSecondary)}
      </Section>
      <Section>
        {summary && <PanelRow><WrappedText text={summary} /></PanelRow>}
        {notes.map(note => <PanelRow key={note}><WrappedText text={note} color={palette.textTertiary} /></PanelRow>)}
      </Section>
    </Panel>
  );
}
