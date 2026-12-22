/**
 * Live Mode Views
 *
 * One stock in detail, or several with a line each. Both fit the window, so nothing scrolls away.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { IntradayData, MarketContext } from '../../services/market.js';
import type { Quote } from '../../types/index.js';
import { samplePoints } from '../../components/data/samplePoints.js';
import { formatChange, formatLargeMoney, formatMoney, formatVolume, majorCurrency } from '../../utils/format.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette } from '../../design/tokens.js';
import { progress } from '../../design/symbols.js';

export const PANEL_WIDTH = 78;
const LABEL_WIDTH = 13;
const CHART_WIDTH = PANEL_WIDTH - 4 - LABEL_WIDTH;
// Rows that everything but the chart needs: the rest of this view, the input box and a spare one
const OTHER_ROWS = 18;
const OTHER_LIST_ROWS = 10;

/** "-$0.47 (-0.12%)", in the stock's own currency */
function formatMove(change: number, percent: number, currency?: string): string {
  return `${change > 0 ? '+' : ''}${formatMoney(change, currency)} (${formatChange(percent, 2)})`;
}

function formatTime(date: Date): string {
  const h = date.getHours();
  const m = date.getMinutes();
  const suffix = h >= 12 ? 'p' : 'a';
  const hour = h > 12 ? h - 12 : h === 0 ? 12 : h;
  return `${hour}:${m.toString().padStart(2, '0')}${suffix}`;
}

function getMarketStateInfo(state: string): { text: string; color: string } {
  switch (state) {
    case 'PRE': return { text: 'PRE-MARKET', color: palette.warning };
    case 'REGULAR': return { text: 'MARKET OPEN', color: palette.positive };
    case 'POST': return { text: 'AFTER-HOURS', color: palette.warning };
    default: return { text: 'MARKET CLOSED', color: palette.textTertiary };
  }
}

// Filled chart of the session's prices, with the high, middle and low beside it
function IntradayChart({ bars, height, currency }: {
  bars: { time: Date; price: number }[];
  height: number;
  currency?: string;
}): React.ReactElement {
  if (bars.length < 2) {
    return (
      <PanelRow>
        <Text color={palette.textTertiary}>The chart starts a few minutes after the market opens</Text>
      </PanelRow>
    );
  }

  const prices = samplePoints(bars.map(bar => bar.price), CHART_WIDTH);
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  const rowOf = (price: number): number => Math.round(((high - price) / (high - low || 1)) * (height - 1));
  const middleRow = Math.floor((height - 1) / 2);
  const labels = new Map([
    [middleRow, high - ((high - low) * middleRow) / (height - 1)],
    [0, high],
    [height - 1, low],
  ]);

  const first = formatTime(bars[0].time);
  const last = formatTime(bars[bars.length - 1].time);

  return (
    <>
      {Array.from({ length: height }, (_, row) => {
        const label = labels.get(row);
        const line = prices.map(price => (rowOf(price) === row ? progress.full : rowOf(price) < row ? progress.empty : ' '));
        return (
          <PanelRow key={row}>
            <InkBox width={LABEL_WIDTH}>
              <Text color={palette.textTertiary} wrap="truncate">{label === undefined ? '' : formatMoney(label, currency)}</Text>
            </InkBox>
            <Text color={palette.accent}>{line.join('')}</Text>
          </PanelRow>
        );
      })}
      <PanelRow>
        <Text color={palette.textTertiary}>
          {' '.repeat(LABEL_WIDTH)}{first}{last.padStart(prices.length - first.length)}
        </Text>
      </PanelRow>
    </>
  );
}

// Where the price is between a low and a high
function RangeRow({ label, price, low, high, currency }: {
  label: string;
  price: number;
  low: number;
  high: number;
  currency?: string;
}): React.ReactElement {
  const width = 20;
  const share = high > low ? (price - low) / (high - low) : 0;
  const filled = Math.max(0, Math.min(width, Math.round(share * width)));

  return (
    <PanelRow>
      <InkBox width={LABEL_WIDTH}><Text color={palette.textTertiary}>{label}</Text></InkBox>
      <Text color={palette.textSecondary}>{formatMoney(low, currency)} </Text>
      <Text color={palette.accent}>{progress.full.repeat(filled)}{progress.empty.repeat(width - filled)}</Text>
      <Text color={palette.textSecondary}> {formatMoney(high, currency)}</Text>
    </PanelRow>
  );
}

function Change({ label, percent }: { label: string; percent: number | null | undefined }): React.ReactElement | null {
  if (percent == null) return null;
  return (
    <InkBox marginRight={3}>
      <Text color={palette.textTertiary}>{label} </Text>
      <Text color={percent >= 0 ? palette.positive : palette.negative}>{formatChange(percent, 2)}</Text>
    </InkBox>
  );
}

/** One stock in detail, short enough for a window of 24 rows */
export function SymbolLiveView({ data, marketContext, rows }: {
  data: IntradayData;
  marketContext: MarketContext;
  rows: number;
}): React.ReactElement {
  const { currency } = data;
  const marketState = getMarketStateInfo(data.marketState);
  const chartHeight = Math.max(3, Math.min(10, rows - OTHER_ROWS));
  const session = data.bars[0]?.time.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const facts = [
    data.marketCap > 0 && `Value ${formatLargeMoney(data.marketCap, majorCurrency(currency))}`,
    data.peRatio && `P/E ${data.peRatio.toFixed(1)}`,
    `Volume ${formatVolume(data.volume)}${data.relativeVolume > 0 ? `, ${(data.relativeVolume * 100).toFixed(0)}% of usual` : ''}`,
  ].filter(Boolean);

  return (
    <Panel
      width={PANEL_WIDTH}
      title={`${data.symbol}  ${formatMoney(data.currentPrice, currency)}  ${formatMove(data.change, data.changePercent, currency)}`}
      titleColor={data.changePercent >= 0 ? palette.positive : palette.negative}
      marginY={0}
    >
      <PanelRow>
        <Text color={marketState.color}>{marketState.text}</Text>
        <Text color={palette.textSecondary}>  {facts.join('  ')}</Text>
      </PanelRow>
      <RangeRow label="Day" price={data.currentPrice} low={data.dayLow} high={data.dayHigh} currency={currency} />
      {data.fiftyTwoWeekHigh > 0 && (
        <RangeRow label="52 weeks" price={data.currentPrice} low={data.fiftyTwoWeekLow} high={data.fiftyTwoWeekHigh} currency={currency} />
      )}
      <Section title={session ? `${session}, every 5 minutes` : 'Prices'}>
        <IntradayChart bars={data.bars} height={chartHeight} currency={currency} />
      </Section>
      <Section>
        <PanelRow>
          <Change label="Week" percent={data.performance.week} />
          <Change label="Month" percent={data.performance.month} />
          <Change label="YTD" percent={data.performance.ytd} />
          <Change label="Year" percent={data.performance.year} />
        </PanelRow>
        <PanelRow>
          <Change label="SPY" percent={marketContext.spy?.changePercent} />
          <Change label="QQQ" percent={marketContext.qqq?.changePercent} />
          {marketContext.vix && (
            <InkBox marginRight={3}><Text color={palette.textTertiary}>VIX {marketContext.vix.value.toFixed(1)}</Text></InkBox>
          )}
          {data.vwap > 0 && <Text color={palette.textTertiary}>VWAP {formatMoney(data.vwap, currency)}</Text>}
        </PanelRow>
      </Section>
    </Panel>
  );
}

/** Several stocks, one line each, as many as the window has room for */
export function QuoteListLiveView({ symbols, quotes, rows }: {
  symbols: string[];
  quotes: Quote[];
  rows: number;
}): React.ReactElement {
  const room = Math.max(1, rows - OTHER_LIST_ROWS);
  const shown = symbols.length > room ? symbols.slice(0, room - 1) : symbols;
  const hidden = symbols.length - shown.length;

  return (
    <Panel width={PANEL_WIDTH} title="Live" marginY={0}>
      <PanelRow>
        <InkBox width={13}><Text color={palette.textTertiary}>Symbol</Text></InkBox>
        <InkBox width={15}><Text color={palette.textTertiary}>Price</Text></InkBox>
        <InkBox width={26}><Text color={palette.textTertiary}>Today</Text></InkBox>
        <Text color={palette.textTertiary}>Volume</Text>
      </PanelRow>
      {shown.map(symbol => {
        const quote = quotes.find(item => item.symbol === symbol);
        return (
          <PanelRow key={symbol}>
            <InkBox width={13}><Text bold color={palette.text}>{symbol}</Text></InkBox>
            {quote ? (
              <>
                <InkBox width={15}><Text color={palette.text}>{formatMoney(quote.price, quote.currency)}</Text></InkBox>
                <InkBox width={26}>
                  <Text color={quote.changePercent >= 0 ? palette.positive : palette.negative}>
                    {formatMove(quote.change, quote.changePercent, quote.currency)}
                  </Text>
                </InkBox>
                <Text color={palette.textSecondary}>{formatVolume(quote.volume)}</Text>
              </>
            ) : (
              <Text color={palette.warning}>No price. Check the symbol.</Text>
            )}
          </PanelRow>
        );
      })}
      {hidden > 0 && (
        <PanelRow>
          <Text color={palette.textTertiary}>{hidden} more. Make the window taller to see them.</Text>
        </PanelRow>
      )}
    </Panel>
  );
}
