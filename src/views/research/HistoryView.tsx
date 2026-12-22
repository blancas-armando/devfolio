/**
 * HistoryView Component
 *
 * Comprehensive historical analysis display with
 * revenue/EPS trends, margins, and price milestones.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { HistoricalAnalysis, HistoricalMetric } from '../../services/history.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { generateSparkline } from '../../design/symbols.js';
import { ReturnsGrid } from '../../components/data/ReturnsGrid.js';
import { ADJUSTED_NOTE, HIDDEN_REVENUE_NOTE } from '../../constants/index.js';
import { formatEventDate, formatLargeMoney, formatMoment, formatMoney } from '../../utils/format.js';

export interface HistoryViewProps {
  analysis: HistoricalAnalysis;
}

// Format percentage
function formatPct(num: number | null): string {
  return num === null ? '-' : `${num.toFixed(1)}%`;
}

// Generate sparkline from historical metrics (reversed to show oldest -> newest)
function metricSparkline(metrics: HistoricalMetric[]): string {
  const values = metrics
    .filter(m => m.value !== null)
    .map(m => m.value!)
    .reverse();
  if (values.length < 2) return '';
  return generateSparkline(values);
}

// Metric trend row with sparkline
function MetricTrendRow({
  label,
  metrics,
  formatter,
  growthRate,
}: {
  label: string;
  metrics: HistoricalMetric[];
  formatter: (n: number | null) => string;
  growthRate?: number | null;
}): React.ReactElement | null {
  if (metrics.every(m => m.value === null)) return null;

  const sparkline = metricSparkline(metrics);
  const current = metrics[0]?.value ?? null;
  const oldest = metrics[metrics.length - 1]?.value ?? null;
  const trend = current !== null && oldest !== null ? current - oldest : null;
  const trendColor = trend !== null && trend >= 0 ? semantic.gain : semantic.loss;

  return (
    <PanelRow>
      <InkBox width={18}>
        <Text color={palette.textTertiary}>{label}</Text>
      </InkBox>
      <InkBox width={12}>
        <Text color={palette.text}>{formatter(current)}</Text>
      </InkBox>
      <InkBox width={12}>
        <Text color={trendColor}>{sparkline}</Text>
      </InkBox>
      {growthRate !== undefined && (
        <InkBox width={12}>
          <Text color={growthRate !== null && growthRate >= 0 ? semantic.positive : semantic.negative}>
            {growthRate !== null ? `${growthRate >= 0 ? '+' : ''}${growthRate.toFixed(1)}%/yr` : '-'}
          </Text>
        </InkBox>
      )}
    </PanelRow>
  );
}

export function HistoryView({ analysis }: HistoryViewProps): React.ReactElement {
  const isQuarterly = analysis.period === 'quarterly';
  const formatStatement = (value: number | null): string => value === null ? '-' : formatLargeMoney(value, analysis.financialCurrency);
  const formatEps = (value: number | null): string => value === null ? '-' : formatMoney(value, analysis.financialCurrency);
  const formatPrice = (value: number | null): string => value === null ? '-' : formatMoney(value, analysis.currency);

  // Yahoo often has fewer periods than asked for, so say how many there really are
  const periodCount = (...histories: HistoricalMetric[][]): string => {
    const count = Math.max(...histories.map(history => history.filter(metric => metric.value !== null).length));
    return `${count} ${isQuarterly ? 'quarter' : 'year'}${count === 1 ? '' : 's'}`;
  };

  const margins = [analysis.grossMarginHistory, analysis.operatingMarginHistory, analysis.netMarginHistory];

  const items = [
    { label: '1M', value: analysis.returns.oneMonth },
    { label: '3M', value: analysis.returns.threeMonth },
    { label: '6M', value: analysis.returns.sixMonth },
    { label: 'YTD', value: analysis.returns.ytd },
    { label: '1Y', value: analysis.returns.oneYear },
    { label: '3Y', value: analysis.returns.threeYear },
    { label: '5Y', value: analysis.returns.fiveYear },
    { label: '10Y', value: analysis.returns.tenYear },
  ];

  return (
    <Panel width={78} title={analysis.symbol}>
      {/* Header */}
      <PanelRow>
        <Text color={palette.text}>{analysis.name}</Text>
      </PanelRow>
      <PanelRow>
        <Text color={palette.textTertiary}>Historical Analysis ({isQuarterly ? 'Quarterly' : 'Annual'})</Text>
        {isQuarterly && (
          <Text color={palette.textMuted}>  Use 'hist {analysis.symbol}' for annual</Text>
        )}
        {!isQuarterly && (
          <Text color={palette.textMuted}>  Use 'hist {analysis.symbol} q' for quarterly</Text>
        )}
      </PanelRow>

      {/* Performance Returns */}
      <Section title="Price Performance (without dividends)">
        <ReturnsGrid items={items} />
      </Section>

      {/* Price Milestones */}
      <Section title="Price Milestones">
        <PanelRow>
          <InkBox width={20}>
            <Text color={palette.textTertiary}>10Y High (close)</Text>
          </InkBox>
          <InkBox width={15}>
            <Text color={palette.text}>
              {formatPrice(analysis.priceMilestones.allTimeHigh)}
            </Text>
          </InkBox>
          <Text color={palette.textMuted}>
            {analysis.priceMilestones.allTimeHighDate
              ? formatEventDate(analysis.priceMilestones.allTimeHighDate, { day: undefined, year: 'numeric' })
              : ''}
          </Text>
        </PanelRow>
        <PanelRow>
          <InkBox width={20}>
            <Text color={palette.textTertiary}>10Y Low (close)</Text>
          </InkBox>
          <InkBox width={15}>
            <Text color={palette.text}>
              {formatPrice(analysis.priceMilestones.allTimeLow)}
            </Text>
          </InkBox>
          <Text color={palette.textMuted}>
            {analysis.priceMilestones.allTimeLowDate
              ? formatEventDate(analysis.priceMilestones.allTimeLowDate, { day: undefined, year: 'numeric' })
              : ''}
          </Text>
        </PanelRow>
        <PanelRow>
          <InkBox width={20}>
            <Text color={palette.textTertiary}>52-Week Range</Text>
          </InkBox>
          <Text color={palette.text}>
            {analysis.priceMilestones.fiftyTwoWeekLow !== null && analysis.priceMilestones.fiftyTwoWeekHigh !== null
              ? `${formatPrice(analysis.priceMilestones.fiftyTwoWeekLow)} - ${formatPrice(analysis.priceMilestones.fiftyTwoWeekHigh)}`
              : '-'}
          </Text>
        </PanelRow>
      </Section>

      {/* Financial Trends */}
      <Section title={`Financial Trends (${periodCount(analysis.revenueHistory, analysis.epsHistory, analysis.fcfHistory)})`}>
        <PanelRow>
          <InkBox width={18}><Text color={palette.textTertiary}>Metric</Text></InkBox>
          <InkBox width={12}><Text color={palette.textTertiary}>Latest</Text></InkBox>
          <InkBox width={12}><Text color={palette.textTertiary}>Trend</Text></InkBox>
          <InkBox width={12}><Text color={palette.textTertiary}>CAGR</Text></InkBox>
        </PanelRow>
        <MetricTrendRow label="Revenue" metrics={analysis.revenueHistory} formatter={formatStatement} growthRate={analysis.revenueGrowthRate} />
        <MetricTrendRow label="EPS" metrics={analysis.epsHistory} formatter={formatEps} growthRate={analysis.epsGrowthRate} />
        <MetricTrendRow label="Free Cash Flow" metrics={analysis.fcfHistory} formatter={formatStatement} />
        {analysis.isRevenueHidden && <PanelRow><Text color={palette.textTertiary}>{HIDDEN_REVENUE_NOTE}</Text></PanelRow>}
      </Section>

      {/* Margin Trends */}
      {margins.flat().some(margin => margin.value !== null) && (
        <Section title={`Margin Trends (${periodCount(...margins)})`}>
          <PanelRow>
            <InkBox width={18}><Text color={palette.textTertiary}>Margin</Text></InkBox>
            <InkBox width={12}><Text color={palette.textTertiary}>Latest</Text></InkBox>
            <InkBox width={12}><Text color={palette.textTertiary}>Trend</Text></InkBox>
          </PanelRow>
          <MetricTrendRow label="Gross Margin" metrics={analysis.grossMarginHistory} formatter={formatPct} />
          <MetricTrendRow label={`Operating Margin${analysis.isOperatingMarginAdjusted ? '*' : ''}`} metrics={analysis.operatingMarginHistory} formatter={formatPct} />
          <MetricTrendRow label="Net Margin" metrics={analysis.netMarginHistory} formatter={formatPct} />
          {analysis.isOperatingMarginAdjusted && <PanelRow><Text color={palette.textTertiary}>{ADJUSTED_NOTE}</Text></PanelRow>}
        </Section>
      )}

      {/* Valuation */}
      <Section title="Valuation">
        <PanelRow>
          <InkBox width={16}><Text color={palette.textTertiary}>P/E</Text></InkBox>
          <InkBox width={12}>
            <Text color={palette.text}>{analysis.peRatio.current !== null ? analysis.peRatio.current.toFixed(1) : '-'}</Text>
          </InkBox>
          <InkBox width={16}><Text color={palette.textTertiary}>EV/Rev</Text></InkBox>
          <InkBox width={12}>
            <Text color={palette.text}>{analysis.evRevenue !== null ? analysis.evRevenue.toFixed(1) : '-'}</Text>
          </InkBox>
        </PanelRow>
        <PanelRow>
          <InkBox width={16}><Text color={palette.textTertiary}>P/S</Text></InkBox>
          <InkBox width={12}>
            <Text color={palette.text}>{analysis.psRatio.current !== null ? analysis.psRatio.current.toFixed(1) : '-'}</Text>
          </InkBox>
          <InkBox width={16}><Text color={palette.textTertiary}>EV/EBITDA</Text></InkBox>
          <InkBox width={12}>
            <Text color={palette.text}>{analysis.evEbitda !== null ? analysis.evEbitda.toFixed(1) : '-'}</Text>
          </InkBox>
        </PanelRow>
        <PanelRow>
          <InkBox width={16}><Text color={palette.textTertiary}></Text></InkBox>
          <InkBox width={12}><Text color={palette.text}></Text></InkBox>
          <InkBox width={16}><Text color={palette.textTertiary}>EV/FCF</Text></InkBox>
          <InkBox width={12}>
            <Text color={palette.text}>{analysis.evFcf !== null ? analysis.evFcf.toFixed(1) : '-'}</Text>
          </InkBox>
        </PanelRow>
      </Section>

      {/* Dividends (if applicable) */}
      {analysis.dividendHistory && (
        <Section title="Dividend History">
          <PanelRow>
            <InkBox width={20}><Text color={palette.textTertiary}>Current Yield</Text></InkBox>
            <Text color={palette.text}>
              {analysis.dividendHistory.currentYield !== null
                ? `${analysis.dividendHistory.currentYield.toFixed(2)}%`
                : '-'}
            </Text>
          </PanelRow>
          {analysis.dividendHistory.fiveYearAvgYield !== null && (
            <PanelRow>
              <InkBox width={20}><Text color={palette.textTertiary}>5Y Avg Yield</Text></InkBox>
              <Text color={palette.text}>{analysis.dividendHistory.fiveYearAvgYield.toFixed(2)}%</Text>
            </PanelRow>
          )}
          {analysis.dividendHistory.payoutRatio !== null && (
            <PanelRow>
              <InkBox width={20}><Text color={palette.textTertiary}>Payout Ratio</Text></InkBox>
              <Text color={palette.text}>{analysis.dividendHistory.payoutRatio.toFixed(0)}%</Text>
            </PanelRow>
          )}
        </Section>
      )}

      {/* Footer */}
      {analysis.asOfDate && (
        <PanelRow>
          <Text color={palette.textTertiary}>Price as of {formatMoment(analysis.asOfDate)}</Text>
        </PanelRow>
      )}
    </Panel>
  );
}

export default HistoryView;
