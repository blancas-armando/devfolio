/**
 * StockComparison Component
 *
 * Side-by-side comparison of multiple stocks with
 * key metrics, valuation, and performance.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { CompanyProfile } from '../../services/market.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { FinancialNotes } from './FinancialNotes.js';
import { formatLargeMoney, formatMoment, formatMoney, formatPercent, majorCurrency } from '../../utils/format.js';

export interface StockComparisonProps {
  stocks: CompanyProfile[];
}

const PANEL_WIDTH = 78;
const LABEL_WIDTH = 16;
const NO_VALUE = '--';

/** Which value wins a row: a ratio of zero or less means losses or no data, so it never does */
type Best = 'highest' | 'lowest' | 'lowestAboveZero';

export function findBest(values: (number | null)[], best: Best): number | null {
  const candidates = values.filter((value): value is number =>
    value !== null && (best === 'highest' || value > 0 || (best === 'lowest' && value === 0)));
  if (candidates.length < 2) return null; // Nothing to be better than
  return best === 'highest' ? Math.max(...candidates) : Math.min(...candidates);
}

const formatPercentShort = (value: number): string => `${value.toFixed(1)}%`;
const formatRatio = (value: number): string => value.toFixed(1);

type RowProps = {
  label: string;
  stocks: CompanyProfile[];
  value: (stock: CompanyProfile) => number | null;
};

function Row({ label, stocks, cell }: {
  label: string;
  stocks: CompanyProfile[];
  cell: (stock: CompanyProfile) => React.ReactElement;
}): React.ReactElement {
  const columnWidth = Math.floor((PANEL_WIDTH - 4 - LABEL_WIDTH) / stocks.length);
  return (
    <PanelRow>
      <InkBox width={LABEL_WIDTH}>
        <Text color={palette.textTertiary}>{label}</Text>
      </InkBox>
      {stocks.map(stock => (
        <InkBox key={stock.symbol} width={columnWidth} paddingRight={1}>{cell(stock)}</InkBox>
      ))}
    </PanelRow>
  );
}

// A row of numbers, with a star on every stock that shows the best one
function NumberRow({ label, stocks, value, format, best }: RowProps & {
  format: (value: number, stock: CompanyProfile) => string;
  best?: Best;
}): React.ReactElement {
  const show = (number: number | null, stock: CompanyProfile): string =>
    number === null ? NO_VALUE : format(number, stock);
  const bestValue = best ? findBest(stocks.map(value), best) : null;

  return (
    <Row label={label} stocks={stocks} cell={(stock) => {
      const text = show(value(stock), stock);
      const isBest = bestValue !== null && text === show(bestValue, stock);
      return <Text color={isBest ? palette.accent : palette.text}>{text}{isBest ? ` ${symbols.star}` : ''}</Text>;
    }} />
  );
}

// A row of gains and losses
function ChangeRow({ label, stocks, value }: RowProps): React.ReactElement {
  return (
    <Row label={label} stocks={stocks} cell={(stock) => {
      const change = value(stock);
      if (change === null) return <Text color={palette.textTertiary}>{NO_VALUE}</Text>;
      return (
        <Text color={change >= 0 ? semantic.positive : semantic.negative}>
          {change >= 0 ? symbols.arrowUp : symbols.arrowDown} {formatPercent(change)}
        </Text>
      );
    }} />
  );
}

export function StockComparisonView({ stocks }: StockComparisonProps): React.ReactElement {
  if (stocks.length === 0) {
    return (
      <Panel width={PANEL_WIDTH} title="Stock Comparison">
        <PanelRow>
          <Text color={palette.textTertiary}>No stocks to compare</Text>
        </PanelRow>
      </Panel>
    );
  }

  const formatPrice = (value: number, stock: CompanyProfile): string => formatMoney(value, stock.currency);
  const formatWhole = (value: number, stock: CompanyProfile): string => formatMoney(value, majorCurrency(stock.currency));
  const formatStatement = (value: number, stock: CompanyProfile): string => formatLargeMoney(value, stock.financialCurrency);

  // Amounts in different currencies can't be ranked
  const samePriceCurrency = new Set(stocks.map(stock => majorCurrency(stock.currency))).size === 1;
  const sameStatementCurrency = new Set(stocks.map(stock => stock.financialCurrency)).size === 1;

  // The oldest price, so the time holds for all of them
  const [oldest] = stocks.flatMap(stock => stock.asOfDate ?? []).sort((a, b) => a.getTime() - b.getTime());

  return (
    <Panel width={PANEL_WIDTH} title="Stock Comparison">
      <Row label="Symbol" stocks={stocks} cell={stock => <Text bold color={palette.text}>{stock.symbol}</Text>} />
      <Row label="Name" stocks={stocks} cell={stock => <Text color={palette.textSecondary} wrap="truncate-end">{stock.name}</Text>} />

      <Section title="Price">
        <NumberRow label="Price" stocks={stocks} value={s => s.price} format={formatPrice} />
        <ChangeRow label="Change" stocks={stocks} value={s => s.changePercent} />
        <NumberRow label="52W High" stocks={stocks} value={s => s.high52w} format={formatPrice} />
        <NumberRow label="52W Low" stocks={stocks} value={s => s.low52w} format={formatPrice} />
      </Section>

      <Section title="Valuation">
        <NumberRow label="Market Cap" stocks={stocks} value={s => s.marketCap} format={(value, s) => formatLargeMoney(value, s.currency)} best={samePriceCurrency ? 'highest' : undefined} />
        <NumberRow label="P/E Ratio" stocks={stocks} value={s => s.peRatio} format={formatRatio} best="lowestAboveZero" />
        <NumberRow label="Forward P/E" stocks={stocks} value={s => s.forwardPE} format={formatRatio} best="lowestAboveZero" />
        <NumberRow label="PEG Ratio" stocks={stocks} value={s => s.pegRatio} format={formatRatio} best="lowestAboveZero" />
        <NumberRow label="P/S Ratio" stocks={stocks} value={s => s.priceToSales} format={formatRatio} best="lowestAboveZero" />
        <NumberRow label="EV/EBITDA" stocks={stocks} value={s => s.evToEbitda} format={formatRatio} best="lowestAboveZero" />
      </Section>

      <Section title="Financials">
        <NumberRow label="Revenue" stocks={stocks} value={s => s.revenue} format={formatStatement} best={sameStatementCurrency ? 'highest' : undefined} />
        <NumberRow label="Qtr Revenue YoY" stocks={stocks} value={s => s.revenueGrowth} format={formatPercentShort} best="highest" />
        <NumberRow label="Gross Margin" stocks={stocks} value={s => s.grossMargin} format={formatPercentShort} best="highest" />
        <NumberRow label="Op Margin" stocks={stocks} value={s => s.operatingMargin} format={(value, s) => `${formatPercentShort(value)}${s.isOperatingMarginAdjusted ? '*' : ''}`} best="highest" />
        <NumberRow label="Net Margin" stocks={stocks} value={s => s.profitMargin} format={formatPercentShort} best="highest" />
        <NumberRow label="EPS" stocks={stocks} value={s => s.eps} format={formatWhole} />
        <FinancialNotes stocks={stocks} />
      </Section>

      <Section title="Balance Sheet">
        <NumberRow label="Total Cash" stocks={stocks} value={s => s.totalCash} format={formatStatement} best={sameStatementCurrency ? 'highest' : undefined} />
        <NumberRow label="Total Debt" stocks={stocks} value={s => s.totalDebt} format={formatStatement} best={sameStatementCurrency ? 'lowest' : undefined} />
        <NumberRow label="Debt/Equity" stocks={stocks} value={s => s.debtToEquity} format={formatRatio} best="lowest" />
        <NumberRow label="Current Ratio" stocks={stocks} value={s => s.currentRatio} format={formatRatio} best="highest" />
      </Section>

      <Section title="Dividends">
        <NumberRow label="Div Yield" stocks={stocks} value={s => s.dividendYield} format={formatPercentShort} best="highest" />
        <NumberRow label="Payout Ratio" stocks={stocks} value={s => s.payoutRatio} format={formatPercentShort} />
      </Section>

      <Section title="Price Performance (without dividends)">
        <ChangeRow label="3M Return" stocks={stocks} value={s => s.threeMonthReturn} />
        <ChangeRow label="YTD Return" stocks={stocks} value={s => s.ytdReturn} />
        <NumberRow label="Beta" stocks={stocks} value={s => s.beta} format={formatRatio} />
      </Section>

      <Section title="Analyst View">
        <NumberRow label="Target Price" stocks={stocks} value={s => s.targetPrice} format={formatPrice} />
        <ChangeRow label="Upside" stocks={stocks} value={s => s.targetPrice ? (s.targetPrice / s.price - 1) * 100 : null} />
        <Row label="Rating" stocks={stocks} cell={stock => (
          <Text color={palette.accent}>{stock.recommendationKey?.replace('_', ' ').toUpperCase() ?? NO_VALUE}</Text>
        )} />
      </Section>

      {/* Footer */}
      <PanelRow>
        <Text color={palette.textTertiary}>
          {symbols.star} best of the group{oldest && ` ${symbols.bullet} Prices as of ${formatMoment(oldest)}`}
        </Text>
      </PanelRow>
    </Panel>
  );
}

export default StockComparisonView;
