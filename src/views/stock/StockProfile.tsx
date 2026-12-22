/**
 * StockProfile Component
 *
 * Displays comprehensive company profile with metrics,
 * chart, and AI quick take.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { CompanyProfile } from '../../services/market.js';
import type { QuickTake } from '../../services/quicktake.js';
import type { RelatedStock } from '../../services/screener.js';
import type { AsciiLogo as AsciiLogoType } from '../../services/logo.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { MetricGrid, type MetricItem } from '../../components/data/MetricGrid.js';
import { PriceWithChange } from '../../components/data/PriceChange.js';
import { ASCIIChart } from '../../components/data/ASCIIChart.js';
import { AsciiLogo } from '../../components/data/AsciiLogo.js';
import { ReturnsGrid } from '../../components/data/ReturnsGrid.js';
import { FinancialNotes, hasHiddenRevenue } from './FinancialNotes.js';
import { WrappedText } from '../../components/output/WrappedText.js';
import { formatLargeMoney, formatLargeNumber, formatMoment, formatMoney, formatPercent, formatPercentValue, formatRatio, majorCurrency } from '../../utils/format.js';

export interface StockProfileProps {
  profile: CompanyProfile;
  quickTake?: QuickTake | null;
  /** Why there is no quick take, when one was expected */
  aiError?: string;
  relatedStocks?: RelatedStock[];
  timeframe?: string;
  logo?: AsciiLogoType | null;
}

const MIN_CHART_POINTS = 10;

// Map timeframe to readable label
const TIMEFRAME_LABELS: Record<string, string> = {
  '1d': '1 day',
  '5d': '5 days',
  '1m': '1 month',
  '3m': '3 months',
  '6m': '6 months',
  '1y': '1 year',
  '5y': '5 years',
  '10y': '10 years',
  'max': 'all time',
  'all': 'all time',
};

export function StockProfile({ profile, quickTake, aiError, relatedStocks, timeframe, logo }: StockProfileProps): React.ReactElement {
  const width = 72;
  const chartLabel = `Price Chart (${TIMEFRAME_LABELS[timeframe ?? '3m'] ?? '90 days'})`;

  const formatPrice = (value: number | null, currency = profile.currency): string =>
    value === null ? 'N/A' : formatMoney(value, currency);
  // Per-share amounts are in pounds even when the price is in pence
  const formatPerShare = (value: number | null): string => formatPrice(value, majorCurrency(profile.currency));
  const formatStatement = (value: number | null): string => formatLargeMoney(value, profile.financialCurrency);

  const priceArrow = profile.changePercent >= 0 ? symbols.arrowUp : symbols.arrowDown;
  const title = `${profile.symbol}  ${formatPrice(profile.price)}  ${priceArrow} ${formatPercent(profile.changePercent)}`;

  // Prepare metrics
  const marketDataMetrics: MetricItem[] = [
    { label: 'Market Cap', value: formatLargeMoney(profile.marketCap, profile.currency) },
    { label: 'Enterprise Value', value: formatLargeMoney(profile.enterpriseValue, profile.currency) },
    { label: '52W High', value: formatPrice(profile.high52w) },
    { label: '52W Low', value: formatPrice(profile.low52w) },
    { label: 'Beta', value: formatRatio(profile.beta) },
    { label: 'Avg Volume', value: formatLargeNumber(profile.avgVolume) },
  ];

  const evFcf = profile.enterpriseValue && profile.freeCashFlow && profile.freeCashFlow > 0
    ? profile.enterpriseValue / profile.freeCashFlow
    : null;

  const valuationMetrics: MetricItem[] = [
    { label: 'P/E Ratio', value: formatRatio(profile.peRatio) },
    { label: 'Forward P/E', value: formatRatio(profile.forwardPE) },
    { label: 'PEG Ratio', value: formatRatio(profile.pegRatio) },
    { label: 'P/S Ratio', value: formatRatio(profile.priceToSales) },
    { label: 'P/B Ratio', value: formatRatio(profile.priceToBook) },
    { label: 'EV/Revenue', value: formatRatio(profile.evToRevenue) },
    { label: 'EV/EBITDA', value: formatRatio(profile.evToEbitda) },
    { label: 'EV/FCF', value: formatRatio(evFcf) },
  ];

  const financialMetrics: MetricItem[] = [
    { label: 'Revenue (TTM)', value: formatStatement(profile.revenue) },
    { label: 'Qtr Revenue YoY', value: formatPercentValue(profile.revenueGrowth) },
    { label: 'Gross Margin', value: formatPercentValue(profile.grossMargin, false) },
    { label: `Operating Margin${profile.isOperatingMarginAdjusted ? '*' : ''}`, value: formatPercentValue(profile.operatingMargin, false) },
    { label: 'Profit Margin', value: formatPercentValue(profile.profitMargin, false) },
    { label: 'Free Cash Flow', value: formatStatement(profile.freeCashFlow) },
  ];

  const balanceSheetMetrics: MetricItem[] = [
    { label: 'Total Cash', value: formatStatement(profile.totalCash) },
    { label: 'Total Debt', value: formatStatement(profile.totalDebt) },
    { label: 'Debt/Equity', value: formatRatio(profile.debtToEquity) },
    { label: 'Current Ratio', value: formatRatio(profile.currentRatio) },
    { label: 'Book Value', value: formatPerShare(profile.bookValue) },
  ];

  // Funds and coins have no revenue or balance sheet, so leave out what is missing
  const metricSections = [
    { title: 'Market Data', metrics: marketDataMetrics },
    { title: 'Valuation', metrics: valuationMetrics },
    { title: 'Financials', metrics: financialMetrics },
    { title: 'Balance Sheet', metrics: balanceSheetMetrics },
  ]
    .map(({ title, metrics }) => ({ title, metrics: metrics.filter(metric => metric.value !== 'N/A') }))
    .filter(({ title, metrics }) => metrics.length > 0 || (title === 'Financials' && hasHiddenRevenue(profile)));

  const sentimentColor = quickTake?.sentiment === 'bullish' ? semantic.positive
    : quickTake?.sentiment === 'bearish' ? semantic.negative
    : semantic.warning;

  const industry = [profile.sector, profile.industry].filter(name => name !== 'N/A').join(' > ');

  const returnItems = [
    { label: '1M', value: profile.oneMonthReturn },
    { label: '3M', value: profile.threeMonthReturn },
    { label: '6M', value: profile.sixMonthReturn },
    { label: 'YTD', value: profile.ytdReturn },
    { label: '1Y', value: profile.oneYearReturn },
    { label: '3Y', value: profile.threeYearReturn },
    { label: '5Y', value: profile.fiveYearReturn },
    { label: '10Y', value: profile.tenYearReturn },
  ];

  return (
    <Panel width={width} title={title}>
      {/* Header with logo */}
      {logo ? (
        <PanelRow>
          <InkBox flexDirection="row">
            <InkBox marginRight={2}>
              <AsciiLogo logo={logo} />
            </InkBox>
            <InkBox flexDirection="column">
              <Text color={palette.text}>{profile.name}</Text>
              {industry !== '' && <Text color={palette.textTertiary}>{industry}</Text>}
            </InkBox>
          </InkBox>
        </PanelRow>
      ) : (
        <>
          {/* Company name */}
          <PanelRow>
            <Text color={palette.text}>{profile.name}</Text>
          </PanelRow>

          {/* Sector & Industry */}
          {industry !== '' && (
            <PanelRow>
              <Text color={palette.textTertiary}>{industry}</Text>
            </PanelRow>
          )}
        </>
      )}

      {/* Description */}
      {profile.description && (
        <Section>
          <PanelRow>
            <InkBox width={width - 4}>
              <Text color={palette.textSecondary} wrap="truncate-end">
                {profile.description.substring(0, 200)}
                {profile.description.length > 200 ? '...' : ''}
              </Text>
            </InkBox>
          </PanelRow>
        </Section>
      )}

      {metricSections.map(({ title, metrics }) => (
        <Section key={title} title={title}>
          {metrics.length > 0 && <PanelRow><MetricGrid metrics={metrics} /></PanelRow>}
          {title === 'Financials' && <FinancialNotes stocks={[profile]} />}
        </Section>
      ))}

      {/* Performance Section */}
      <Section title="Price Performance (without dividends)">
        <ReturnsGrid items={returnItems} />
      </Section>

      {/* Dividends Section (if applicable) */}
      {(profile.dividendYield ?? 0) > 0 && (
        <Section title="Dividends">
          <PanelRow>
            <MetricGrid
              metrics={[
                { label: 'Dividend Yield', value: formatPercentValue(profile.dividendYield, false) },
                { label: 'Dividend Rate', value: formatPerShare(profile.dividendRate) },
                { label: 'Payout Ratio', value: formatPercentValue(profile.payoutRatio, false) },
                { label: 'Ex-Dividend', value: profile.exDividendDate ?? 'N/A' },
              ]}
              columns={2}
            />
          </PanelRow>
        </Section>
      )}

      {/* AI Quick Take Section */}
      {quickTake && (
        <Section title="AI Quick Take">
          <PanelRow>
            <InkBox flexShrink={0}>
              <Text color={sentimentColor}>
                {quickTake.sentiment === 'bullish' ? symbols.arrowUp : quickTake.sentiment === 'bearish' ? symbols.arrowDown : '-'}{' '}
              </Text>
            </InkBox>
            <WrappedText color={quickTake.sentiment === 'neutral' ? palette.text : sentimentColor} text={quickTake.summary} />
          </PanelRow>
          <PanelRow>
            <WrappedText color={palette.textTertiary} text={`Key: ${quickTake.keyPoint}`} />
          </PanelRow>
        </Section>
      )}
      {aiError && (
        <Section title="AI Quick Take">
          <PanelRow>
            <WrappedText color={semantic.warning} text={aiError} />
          </PanelRow>
        </Section>
      )}

      {/* Price Chart Section */}
      {profile.historicalData.length > MIN_CHART_POINTS ? (
        <Section title={chartLabel}>
          <PanelRow>
            <ASCIIChart
              data={profile.historicalData.map(d => ({ date: d.date, value: d.close }))}
              width={width - 4}
              height={8}
              currency={profile.currency}
            />
          </PanelRow>
        </Section>
      ) : timeframe && (
        <Section title={chartLabel}>
          <PanelRow>
            <Text color={palette.textTertiary}>Too few prices to draw this. Try 1m, 3m, 6m, 1y, 5y or max</Text>
          </PanelRow>
        </Section>
      )}

      {/* Related Stocks Section */}
      {relatedStocks && relatedStocks.length > 0 && (
        <Section title="Related Stocks">
          {relatedStocks.slice(0, 4).map((stock) => (
            <PanelRow key={stock.symbol}>
              <InkBox width={11}>
                <Text color={palette.text}>{stock.symbol}</Text>
              </InkBox>
              <InkBox width={22}>
                <Text color={palette.textTertiary}>{stock.name.substring(0, 20)}</Text>
              </InkBox>
              <InkBox width={15}>
                <Text color={palette.text}>{formatMoney(stock.price, stock.currency)}</Text>
              </InkBox>
              <Text color={stock.changePercent >= 0 ? semantic.positive : semantic.negative}>
                {stock.changePercent >= 0 ? symbols.arrowUp : symbols.arrowDown}
                {Math.abs(stock.changePercent).toFixed(1)}%
              </Text>
            </PanelRow>
          ))}
        </Section>
      )}

      {/* The top has scrolled away in a short window, so the price is here too */}
      <PanelRow>
        <PriceWithChange
          price={profile.price}
          change={profile.change}
          changePercent={profile.changePercent}
          currency={profile.currency}
        />
        {profile.asOfDate && <Text color={palette.textTertiary}>{'  '}As of {formatMoment(profile.asOfDate)}</Text>}
      </PanelRow>
    </Panel>
  );
}

export default StockProfile;
