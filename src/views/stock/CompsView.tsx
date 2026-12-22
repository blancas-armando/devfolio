/**
 * CompsView Component
 *
 * One row per company: size, returns, valuation and financials, with the middle value of the peers.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { Comps } from '../../services/comps.js';
import { compsColumns, differenceInPercent, formatValue, peerMedian, summarize, type Column } from '../../services/compsTable.js';
import type { CompanyProfile } from '../../services/market.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { WrappedText } from '../../components/output/WrappedText.js';
import { palette } from '../../design/tokens.js';
import { useWindowSize } from '../../design/useWindowSize.js';
import { majorCurrency } from '../../utils/format.js';

const SYMBOL_WIDTH = 8;
const MIN_NAME_WIDTH = 15;
const MAX_NAME_WIDTH = 24;
/** Borders and the space inside them */
const PANEL_EDGES = 4;

/** "The Coca-Cola Company" as "Coca-Cola", to fit more of the name */
const shortName = (name: string): string =>
  name.replace(/^The /, '').replace(/,?(?: &)? (?:Inc|Incorporated|Corp|Corporation|Company|Co|plc|N\.?V|S\.?A|Limited|Ltd)\.?$/i, '');

export function CompsView({ comps }: { comps: Comps }): React.ReactElement {
  const { columns: windowWidth } = useWindowSize();
  const { target, peers, isOwnChoice } = comps;

  const allColumns = compsColumns(comps);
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
    columns.some(({ label }) => label === 'Growth') ? 'Growth: revenue in the latest quarter against a year earlier.' : '',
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
