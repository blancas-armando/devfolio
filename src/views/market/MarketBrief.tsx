/**
 * MarketBrief Component
 *
 * Daily market summary with AI narrative, indices,
 * sectors, movers, and upcoming earnings.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { MarketBrief, MarketNarrative } from '../../services/brief.js';
import type { MarketIndicator } from '../../services/market.js';
import { WrappedText } from '../../components/output/WrappedText.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { describeVix, formatChange, formatCurrency, formatEventDate, formatLargeMoney, truncate } from '../../utils/format.js';
import { stripControlCodes } from '../../utils/html.js';
import { SectorStrip } from './SectorStrip.js';

export interface MarketBriefProps {
  brief: MarketBrief;
}

// Index row component
function IndexRow({ name, price, changePercent, weekChange }: {
  name: string;
  price: number;
  changePercent: number;
  weekChange: number | null;
}): React.ReactElement {
  const isUp = changePercent >= 0;
  const arrow = isUp ? symbols.arrowUp : symbols.arrowDown;
  const priceStr = price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  return (
    <PanelRow>
      <InkBox width={14}>
        <Text color={palette.text}>{name}</Text>
      </InkBox>
      <InkBox width={12}>
        <Text color={palette.text}>{priceStr}</Text>
      </InkBox>
      <InkBox width={10}>
        <Text color={isUp ? semantic.positive : semantic.negative}>
          {arrow} {formatChange(changePercent, 2)}
        </Text>
      </InkBox>
      {weekChange !== null && (
        <Text color={palette.textTertiary}>
          {formatChange(weekChange)} in a week
        </Text>
      )}
    </PanelRow>
  );
}

function IndicatorRow({ name, value, change, isUp }: {
  name: string;
  value: string;
  change: string;
  isUp: boolean;
}): React.ReactElement {
  return (
    <PanelRow>
      <InkBox width={12}>
        <Text color={palette.textTertiary}>{name}</Text>
      </InkBox>
      <Text color={palette.text}>{value} </Text>
      <Text color={isUp ? semantic.positive : semantic.negative}>({change})</Text>
    </PanelRow>
  );
}

function PriceRow({ name, indicator }: { name: string; indicator: MarketIndicator }): React.ReactElement {
  const { value, changePercent } = indicator;
  return <IndicatorRow name={name} value={formatCurrency(value)} change={formatChange(changePercent)} isUp={changePercent >= 0} />;
}

/** Yields move in basis points: from 4.10% to 4.15% is 5 bp */
export function formatBasisPoints(points: number): string {
  const basisPoints = Math.round(points * 100);
  return `${basisPoints > 0 ? '+' : ''}${basisPoints || 0} bp`;
}

// Mover row component
function MoverRow({ symbol, name, changePercent, price }: {
  symbol: string;
  name: string;
  changePercent: number;
  price: number;
}): React.ReactElement {
  const isUp = changePercent >= 0;
  const arrow = isUp ? symbols.arrowUp : symbols.arrowDown;

  return (
    <PanelRow>
      <Text color={isUp ? semantic.positive : semantic.negative}>{arrow} </Text>
      <InkBox width={8}>
        <Text color={palette.text}>{symbol}</Text>
      </InkBox>
      <InkBox width={9}>
        <Text color={isUp ? semantic.positive : semantic.negative}>
          {formatChange(changePercent)}
        </Text>
      </InkBox>
      <InkBox width={10}>
        <Text color={palette.textTertiary}>{formatCurrency(price)}</Text>
      </InkBox>
      <Text color={palette.textTertiary}>{name.substring(0, 25)}</Text>
    </PanelRow>
  );
}

// AI Narrative section
function NarrativeSection({ narrative }: { narrative: MarketNarrative }): React.ReactElement {
  return (
    <>
      <PanelRow>
        <Text bold color={palette.accent}>{narrative.headline}</Text>
      </PanelRow>
      <PanelRow>
        <InkBox width={72}>
          <WrappedText color={palette.text} text={narrative.summary} />
        </InkBox>
      </PanelRow>
      {narrative.sectorAnalysis && (
        <PanelRow>
          <InkBox width={72}>
            <WrappedText color={palette.textSecondary} text={narrative.sectorAnalysis} />
          </InkBox>
        </PanelRow>
      )}
      {narrative.keyThemes.length > 0 && (
        <PanelRow>
          <InkBox flexShrink={0}><Text color={palette.textTertiary}>Themes: </Text></InkBox>
          <WrappedText color={palette.info} text={narrative.keyThemes.join(' | ')} />
        </PanelRow>
      )}
      {narrative.outlook && (
        <PanelRow>
          <InkBox flexShrink={0}><Text color={palette.textTertiary}>Outlook: </Text></InkBox>
          <WrappedText color={palette.text} text={narrative.outlook} />
        </PanelRow>
      )}
    </>
  );
}

export function MarketBriefView({ brief }: MarketBriefProps): React.ReactElement {
  const { data, narrative, aiError } = brief;
  const gainers = data.gainers.filter(mover => mover.changePercent > 0).slice(0, 5);
  const losers = data.losers.filter(mover => mover.changePercent < 0).slice(0, 5);
  const today = data.asOfDate.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  return (
    <Panel width={78} title="MARKET BRIEF">
      {/* Date header */}
      <PanelRow>
        <Text color={palette.textTertiary}>{today}</Text>
        {data.priceDay !== 'today' && (
          <Text color={semantic.warning}>  Stock prices: {data.priceDay ?? 'last session'}</Text>
        )}
      </PanelRow>

      {/* AI Narrative */}
      {narrative && (
        <Section title="AI Summary">
          <NarrativeSection narrative={narrative} />
        </Section>
      )}

      {aiError && (
        <Section title="AI Summary">
          <PanelRow>
            <WrappedText color={semantic.warning} text={aiError} />
          </PanelRow>
        </Section>
      )}

      {/* Major Indices */}
      {data.indices.length > 0 && (
        <Section title="Major Indices">
          {data.indices.map((idx) => (
            <IndexRow
              key={idx.symbol}
              name={idx.name}
              price={idx.price}
              changePercent={idx.changePercent}
              weekChange={idx.weekChange}
            />
          ))}
        </Section>
      )}

      {/* Market Indicators */}
      <Section title="Indicators">
        {data.indicators.vix && (
          <PanelRow>
            <InkBox width={12}>
              <Text color={palette.textTertiary}>VIX</Text>
            </InkBox>
            <Text color={data.indicators.vix.value > 25 ? semantic.negative : data.indicators.vix.value > 20 ? semantic.warning : semantic.positive}>
              {data.indicators.vix.value.toFixed(2)}
            </Text>
            <Text color={palette.textTertiary}>
              {` (${describeVix(data.indicators.vix.value)})`}
            </Text>
          </PanelRow>
        )}
        {data.indicators.treasury10Y && (
          <IndicatorRow
            name="10Y Yield"
            value={`${data.indicators.treasury10Y.value.toFixed(2)}%`}
            change={formatBasisPoints(data.indicators.treasury10Y.change)}
            isUp={data.indicators.treasury10Y.change >= 0}
          />
        )}
        {data.indicators.oil && <PriceRow name="Crude Oil" indicator={data.indicators.oil} />}
        {data.indicators.gold && <PriceRow name="Gold" indicator={data.indicators.gold} />}
        {data.indicators.bitcoin && <PriceRow name="Bitcoin" indicator={data.indicators.bitcoin} />}
      </Section>

      {/* Sectors */}
      {data.sectors.length > 0 && (
        <Section title="Sector Performance">
          <PanelRow>
            <SectorStrip sectors={data.sectors} />
          </PanelRow>
        </Section>
      )}

      {/* Top Gainers */}
      {gainers.length > 0 && (
        <Section title={`Top Gainers of ${data.breadth.total} large companies`}>
          {gainers.map((m) => (
            <MoverRow
              key={m.symbol}
              symbol={m.symbol}
              name={m.name}
              changePercent={m.changePercent}
              price={m.price}
            />
          ))}
        </Section>
      )}

      {/* Top Losers */}
      {losers.length > 0 && (
        <Section title={`Top Losers of ${data.breadth.total} large companies`}>
          {losers.map((m) => (
            <MoverRow
              key={m.symbol}
              symbol={m.symbol}
              name={m.name}
              changePercent={m.changePercent}
              price={m.price}
            />
          ))}
        </Section>
      )}

      {/* Market Breadth */}
      <PanelRow>
        <Text color={palette.textTertiary}>Breadth: </Text>
        <Text color={semantic.positive}>{data.breadth.advancing} advancing</Text>
        <Text color={palette.textTertiary}> / </Text>
        <Text color={semantic.negative}>{data.breadth.declining} declining</Text>
        <Text color={palette.textTertiary}> of {data.breadth.total} large companies</Text>
      </PanelRow>

      {/* Upcoming Earnings */}
      {data.upcomingEarnings.length > 0 && (
        <Section title="Upcoming Earnings">
          {data.upcomingEarnings.slice(0, 4).map((e) => (
            <PanelRow key={e.symbol}>
              <InkBox width={8}>
                <Text color={palette.text}>{e.symbol}</Text>
              </InkBox>
              <InkBox width={14}>
                <Text color={palette.textTertiary}>
                  {formatEventDate(e.date)}
                </Text>
              </InkBox>
              {e.estimate !== null && (
                <Text color={palette.textTertiary}>Est: {formatCurrency(e.estimate)}</Text>
              )}
              {e.marketCap !== null && (
                <Text color={palette.textTertiary}> ({formatLargeMoney(e.marketCap)})</Text>
              )}
            </PanelRow>
          ))}
        </Section>
      )}

      {/* Top News */}
      {data.topNews.length > 0 && (
        <Section title="Headlines">
          {data.topNews.slice(0, 4).map((news, i) => (
            <PanelRow key={i}>
              <Text color={palette.textTertiary}>{symbols.bullet} </Text>
              <Text color={palette.text}>
                {truncate(stripControlCodes(news.title), 65)}
              </Text>
            </PanelRow>
          ))}
        </Section>
      )}

      {/* Footer */}
      <PanelRow>
        <Text color={palette.textTertiary}>
          Generated at {data.asOfDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
        </Text>
      </PanelRow>
    </Panel>
  );
}

export default MarketBriefView;
