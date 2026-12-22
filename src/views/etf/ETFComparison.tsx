/**
 * ETFComparison Component
 *
 * Side-by-side comparison of multiple ETFs with
 * expense ratios, yields, performance, and holdings.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { ETFProfile } from '../../types/index.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { formatChange, formatLargeMoney, formatMoney, majorCurrency, truncate } from '../../utils/format.js';
import { findBest } from '../stock/StockComparison.js';

export interface ETFComparisonProps {
  etfs: ETFProfile[];
}

const PANEL_WIDTH = 78;
const LABEL_WIDTH = 18;
const NO_VALUE = '--';

type RowProps = {
  label: string;
  etfs: ETFProfile[];
  value: (etf: ETFProfile) => number | null;
};

function Row({ label, etfs, cell }: {
  label: string;
  etfs: ETFProfile[];
  cell: (etf: ETFProfile) => React.ReactElement;
}): React.ReactElement {
  const columnWidth = Math.floor((PANEL_WIDTH - 4 - LABEL_WIDTH) / etfs.length);
  return (
    <PanelRow>
      <InkBox width={LABEL_WIDTH}>
        <Text color={palette.textTertiary}>{label}</Text>
      </InkBox>
      {etfs.map(etf => (
        <InkBox key={etf.symbol} width={columnWidth} paddingRight={1}>{cell(etf)}</InkBox>
      ))}
    </PanelRow>
  );
}

function TextRow({ label, etfs, text }: {
  label: string;
  etfs: ETFProfile[];
  text: (etf: ETFProfile) => string;
}): React.ReactElement {
  return (
    <Row label={label} etfs={etfs} cell={etf => (
      <Text color={palette.textSecondary} wrap="truncate-end">{text(etf)}</Text>
    )} />
  );
}

// A row of numbers, with a star on every fund that shows the best one
function NumberRow({ label, etfs, value, format, best }: RowProps & {
  format: (value: number) => string;
  best?: 'highest' | 'lowest';
}): React.ReactElement {
  const bestValue = best ? findBest(etfs.map(value), best) : null;

  return (
    <Row label={label} etfs={etfs} cell={(etf) => {
      const number = value(etf);
      if (number === null) return <Text color={palette.textTertiary}>{NO_VALUE}</Text>;
      const text = format(number);
      const isBest = bestValue !== null && text === format(bestValue);
      return <Text color={isBest ? palette.accent : palette.text}>{text}{isBest ? ` ${symbols.star}` : ''}</Text>;
    }} />
  );
}

// A row of gains and losses
function ReturnRow({ label, etfs, value }: RowProps): React.ReactElement {
  return (
    <Row label={label} etfs={etfs} cell={(etf) => {
      const percent = value(etf);
      if (percent === null) return <Text color={palette.textTertiary}>{NO_VALUE}</Text>;
      return <Text color={percent >= 0 ? semantic.positive : semantic.negative}>{formatChange(percent, 2)}</Text>;
    }} />
  );
}

const formatPercent = (value: number): string => `${value.toFixed(1)}%`;
const formatPrecisePercent = (value: number): string => `${value.toFixed(2)}%`;
const formatRatio = (value: number): string => value.toFixed(2);

export function ETFComparisonView({ etfs }: ETFComparisonProps): React.ReactElement {
  if (etfs.length === 0) {
    return (
      <Panel width={PANEL_WIDTH} title="ETF Comparison">
        <PanelRow>
          <Text color={palette.textTertiary}>No ETFs to compare</Text>
        </PanelRow>
      </Panel>
    );
  }

  // Get union of all sector names
  const allSectors = new Set<string>();
  etfs.forEach(e => Object.keys(e.sectorWeights).forEach(s => allSectors.add(s)));
  const heaviest = (sector: string) => Math.max(...etfs.map(e => e.sectorWeights[sector] ?? 0));
  const sectorList = Array.from(allSectors).sort((a, b) => heaviest(b) - heaviest(a)).slice(0, 6);

  return (
    <Panel width={PANEL_WIDTH} title="ETF Comparison">
      <Row label="Symbol" etfs={etfs} cell={etf => <Text bold color={palette.text}>{etf.symbol}</Text>} />
      <Row label="Price" etfs={etfs} cell={etf => <Text color={palette.text}>{formatMoney(etf.price, etf.currency)}</Text>} />
      <ReturnRow label="Today" etfs={etfs} value={etf => etf.changePercent} />
      <TextRow label="Name" etfs={etfs} text={etf => etf.name} />
      <TextRow label="Category" etfs={etfs} text={etf => etf.category ?? NO_VALUE} />

      <Section title="Key Metrics">
        <NumberRow label="Expense Ratio" etfs={etfs} value={etf => etf.expenseRatio} format={formatPrecisePercent} best="lowest" />
        <NumberRow label="Dividend Yield" etfs={etfs} value={etf => etf.yield} format={formatPrecisePercent} best="highest" />
        <TextRow label="Fund Size" etfs={etfs} text={etf => formatLargeMoney(etf.totalAssets, majorCurrency(etf.currency))} />
      </Section>

      <Section title="Performance (dividends included)">
        <ReturnRow label="YTD" etfs={etfs} value={etf => etf.ytdReturn} />
        <ReturnRow label="1 Year" etfs={etfs} value={etf => etf.oneYearReturn} />
        <ReturnRow label="3 Years, a year" etfs={etfs} value={etf => etf.threeYearReturn} />
        <ReturnRow label="5 Years, a year" etfs={etfs} value={etf => etf.fiveYearReturn} />
      </Section>

      <Section title="Risk (5 years)">
        <NumberRow label="Beta" etfs={etfs} value={etf => etf.beta} format={formatRatio} />
        <NumberRow label="Sharpe Ratio" etfs={etfs} value={etf => etf.sharpeRatio} format={formatRatio} best="highest" />
      </Section>

      <Section title="Asset Allocation">
        <NumberRow label="Stocks" etfs={etfs} value={etf => etf.stockPosition} format={formatPercent} />
        <NumberRow label="Bonds" etfs={etfs} value={etf => etf.bondPosition} format={formatPercent} />
        <NumberRow label="Cash" etfs={etfs} value={etf => etf.cashPosition} format={formatPercent} />
      </Section>

      {sectorList.length > 0 && (
        <Section title="Top Sectors">
          {sectorList.map(sector => (
            <NumberRow
              key={sector}
              label={truncate(sector, LABEL_WIDTH - 1)}
              etfs={etfs}
              value={etf => etf.sectorWeights[sector] ?? null}
              format={formatPercent}
            />
          ))}
        </Section>
      )}

      <Section title="Top 3 Holdings">
        {[0, 1, 2].map(rank => (
          <TextRow key={rank} label={`#${rank + 1}`} etfs={etfs} text={({ topHoldings }) => {
            const holding = topHoldings[rank];
            return holding ? `${holding.symbol} ${formatPercent(holding.weight)}` : NO_VALUE;
          }} />
        ))}
      </Section>

      <PanelRow>
        <Text color={palette.textTertiary}>{symbols.star} Best of these funds. Only stock funds have a beta.</Text>
      </PanelRow>
    </Panel>
  );
}

export default ETFComparisonView;
