/**
 * ETFProfile Component
 *
 * Displays comprehensive ETF profile with holdings,
 * sector breakdown, and performance.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { ETFProfile as ETFProfileType } from '../../types/index.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { ASCIIChart } from '../../components/data/ASCIIChart.js';
import { formatChange, formatLargeMoney, formatMoney, majorCurrency } from '../../utils/format.js';

export interface ETFProfileProps {
  etf: ETFProfileType;
}

const NO_VALUE = '--';
const SYMBOL_WIDTH = 12; // Fits foreign symbols such as 005930.KS

function Return({ percent, digits = 2 }: { percent: number | null | undefined; digits?: number }): React.ReactElement {
  if (percent == null) return <Text color={palette.textTertiary}>{NO_VALUE}</Text>;
  return <Text color={percent >= 0 ? semantic.positive : semantic.negative}>{formatChange(percent, digits)}</Text>;
}

/** A row of periods with the return for each one below it */
function ReturnRows({ returns }: { returns: { label: string; percent: number | null }[] }): React.ReactElement {
  return (
    <>
      <PanelRow>
        {returns.map(({ label }) => (
          <InkBox key={label} width={17}><Text color={palette.textTertiary}>{label}</Text></InkBox>
        ))}
      </PanelRow>
      <PanelRow>
        {returns.map(({ label, percent }) => (
          <InkBox key={label} width={17}><Return percent={percent} /></InkBox>
        ))}
      </PanelRow>
    </>
  );
}

// Metric row component
function MetricRow({ label, value, valueColor }: {
  label: string;
  value: string;
  valueColor?: string;
}): React.ReactElement {
  return (
    <PanelRow>
      <InkBox width={12}>
        <Text color={palette.textTertiary}>{label}</Text>
      </InkBox>
      <Text color={valueColor ?? palette.text}>{value}</Text>
    </PanelRow>
  );
}

// Holding row component
function HoldingRow({ symbol, weight, changePercent, threeMonthReturn, ytdReturn }: {
  symbol: string;
  weight: number;
  changePercent?: number;
  threeMonthReturn?: number;
  ytdReturn?: number;
}): React.ReactElement {
  return (
    <PanelRow>
      <InkBox width={SYMBOL_WIDTH}>
        <Text bold color={palette.text}>{symbol}</Text>
      </InkBox>
      <InkBox width={8}>
        <Text color={semantic.warning}>{weight.toFixed(1)}%</Text>
      </InkBox>
      <InkBox width={9}><Return percent={changePercent} digits={1} /></InkBox>
      <InkBox width={9}><Return percent={threeMonthReturn} digits={1} /></InkBox>
      <InkBox width={9}><Return percent={ytdReturn} digits={1} /></InkBox>
    </PanelRow>
  );
}

// Allocation bar component
function AllocationBar({ label, value, color }: {
  label: string;
  value: number;
  color: string;
}): React.ReactElement {
  const barWidth = 30;
  const bars = Math.round((value / 100) * barWidth);
  return (
    <PanelRow>
      <Text color={color}>{symbols.blockFull.repeat(bars)}</Text>
      <Text> </Text>
      <Text color={palette.text}>{value.toFixed(0)}% {label}</Text>
    </PanelRow>
  );
}

// Sector bar component
function SectorBar({ name, weight, maxWeight }: {
  name: string;
  weight: number;
  maxWeight: number;
}): React.ReactElement {
  const barWidth = 20;
  const bars = Math.round((weight / maxWeight) * barWidth);
  return (
    <PanelRow>
      <InkBox width={24}>
        <Text color={palette.textTertiary}>{name}</Text>
      </InkBox>
      <InkBox width={8}>
        <Text color={palette.text}>{weight.toFixed(1)}%</Text>
      </InkBox>
      <Text color={palette.accent}>{symbols.blockFull.repeat(bars)}</Text>
    </PanelRow>
  );
}

export function ETFProfileView({ etf }: ETFProfileProps): React.ReactElement {
  const price = formatMoney(etf.price, etf.currency);
  const isUp = etf.changePercent >= 0;
  const arrow = isUp ? symbols.arrowUp : symbols.arrowDown;

  // Get sorted sectors
  const sectors = Object.entries(etf.sectorWeights).sort((a, b) => b[1] - a[1]);
  const maxSectorWeight = sectors.length > 0 ? Math.max(...sectors.map(([_, w]) => w)) : 0;

  return (
    <Panel width={72} title={`${etf.symbol}  ${price}  ${formatChange(etf.changePercent, 2)}`}>
      {/* ETF name */}
      <PanelRow>
        <Text color={palette.text}>{etf.name}</Text>
      </PanelRow>

      {/* Family and category */}
      <PanelRow>
        <Text color={palette.textTertiary}>{etf.family ?? 'Unknown'} {symbols.bullet} {etf.category ?? 'ETF'}</Text>
      </PanelRow>

      {/* Key Metrics */}
      <Section title="Key Metrics">
        <PanelRow>
          <InkBox width={12}>
            <Text color={palette.textTertiary}>Price</Text>
          </InkBox>
          <Text bold color={palette.text}>{price}</Text>
          <Text>  </Text>
          <Text color={isUp ? semantic.positive : semantic.negative}>
            {arrow} {formatMoney(etf.change, etf.currency)} ({formatChange(etf.changePercent, 2)})
          </Text>
        </PanelRow>
        <MetricRow
          label="Yield"
          value={etf.yield !== null ? `${etf.yield.toFixed(2)}%` : 'N/A'}
          valueColor={etf.yield !== null ? semantic.positive : undefined}
        />
        <MetricRow
          label="Expense"
          value={etf.expenseRatio !== null ? `${etf.expenseRatio.toFixed(2)}%` : 'N/A'}
          valueColor={semantic.warning}
        />
        <MetricRow label="Fund size" value={formatLargeMoney(etf.totalAssets, majorCurrency(etf.currency))} />
        {etf.inceptionDate && (
          <MetricRow
            label="Inception"
            value={etf.inceptionDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
          />
        )}
      </Section>

      {/* Top Holdings */}
      {etf.topHoldings.length > 0 && (
        <Section title="Top Holdings (price change)">
          <PanelRow>
            <InkBox width={SYMBOL_WIDTH}><Text color={palette.textTertiary}>Symbol</Text></InkBox>
            <InkBox width={8}><Text color={palette.textTertiary}>Weight</Text></InkBox>
            <InkBox width={9}><Text color={palette.textTertiary}>Today</Text></InkBox>
            <InkBox width={9}><Text color={palette.textTertiary}>3M</Text></InkBox>
            <InkBox width={9}><Text color={palette.textTertiary}>YTD</Text></InkBox>
          </PanelRow>
          {etf.topHoldings.slice(0, 10).map((h) => (
            <HoldingRow
              key={h.symbol}
              symbol={h.symbol}
              weight={h.weight}
              changePercent={h.changePercent}
              threeMonthReturn={h.threeMonthReturn}
              ytdReturn={h.ytdReturn}
            />
          ))}
        </Section>
      )}

      {/* Asset Allocation */}
      {(etf.stockPosition !== null || etf.bondPosition !== null || etf.cashPosition !== null) && (
        <Section title="Asset Allocation">
          {etf.stockPosition !== null && etf.stockPosition > 0 && (
            <AllocationBar label="Stocks" value={etf.stockPosition} color={palette.info} />
          )}
          {etf.bondPosition !== null && etf.bondPosition > 0 && (
            <AllocationBar label="Bonds" value={etf.bondPosition} color={semantic.positive} />
          )}
          {etf.cashPosition !== null && etf.cashPosition > 0 && (
            <AllocationBar label="Cash" value={etf.cashPosition} color={semantic.warning} />
          )}
        </Section>
      )}

      {/* Sector Breakdown */}
      {sectors.length > 0 && (
        <Section title="Sector Breakdown">
          {sectors.slice(0, 6).map(([name, weight]) => (
            <SectorBar
              key={name}
              name={name}
              weight={weight}
              maxWeight={maxSectorWeight}
            />
          ))}
          {sectors.length > 6 && (
            <PanelRow>
              <Text color={palette.textTertiary}>
                Other sectors: {sectors.slice(6).reduce((sum, [_, w]) => sum + w, 0).toFixed(1)}%
              </Text>
            </PanelRow>
          )}
        </Section>
      )}

      {/* Performance */}
      <Section title="Performance (dividends included)">
        <ReturnRows
          returns={[
            { label: '1 Month', percent: etf.oneMonthReturn },
            { label: '3 Months', percent: etf.threeMonthReturn },
            { label: '6 Months', percent: etf.sixMonthReturn },
            { label: 'YTD', percent: etf.ytdReturn },
          ]}
        />
        <ReturnRows
          returns={[
            { label: '1 Year', percent: etf.oneYearReturn },
            { label: '3 Years, a year', percent: etf.threeYearReturn },
            { label: '5 Years, a year', percent: etf.fiveYearReturn },
          ]}
        />
      </Section>

      {/* Price Chart */}
      {etf.historicalData.length > 1 && (
        <Section title="Price Chart (90 days)">
          <PanelRow>
            <ASCIIChart
              data={etf.historicalData.map(({ date, close }) => ({ date, value: close }))}
              width={66}
              height={8}
              currency={etf.currency}
            />
          </PanelRow>
        </Section>
      )}

      {/* Footer with timestamp */}
      <PanelRow>
        <Text color={palette.textTertiary}>
          {etf.symbol} {price} as of {etf.asOfDate.toLocaleString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit'
          })}
        </Text>
      </PanelRow>
    </Panel>
  );
}

export default ETFProfileView;
