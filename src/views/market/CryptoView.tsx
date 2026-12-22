/**
 * Crypto Views
 *
 * The largest cryptocurrencies, and a profile of one.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { CryptoProfile, CryptoQuote } from '../../services/crypto.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { MetricGrid } from '../../components/data/MetricGrid.js';
import { palette, semantic } from '../../design/tokens.js';
import { formatChange, formatCurrency, formatLargeNumber } from '../../utils/format.js';

/** Many coins cost a fraction of a cent, which two decimals would show as $0.00 */
function formatCoinPrice(price: number | null): string {
  if (price === null) return 'N/A';
  return price >= 1 ? formatCurrency(price) : `$${price.toPrecision(4)}`;
}

function changeColor(percent: number | null): string {
  return (percent ?? 0) >= 0 ? semantic.positive : semantic.negative;
}

export function CryptoListView({ quotes }: { quotes: CryptoQuote[] }): React.ReactElement {
  return (
    <Panel width={72} title="Top Cryptocurrencies">
      <PanelRow>
        <InkBox width={5}><Text color={palette.textTertiary}>#</Text></InkBox>
        <InkBox width={9}><Text color={palette.textTertiary}>Symbol</Text></InkBox>
        <InkBox width={15}><Text color={palette.textTertiary}>Price</Text></InkBox>
        <InkBox width={10}><Text color={palette.textTertiary}>24h</Text></InkBox>
        <InkBox width={11}><Text color={palette.textTertiary}>Mkt Cap</Text></InkBox>
        <Text color={palette.textTertiary}>Name</Text>
      </PanelRow>
      {quotes.map((quote, i) => (
        <PanelRow key={quote.id}>
          <InkBox width={5}><Text color={palette.textTertiary}>{i + 1}.</Text></InkBox>
          <InkBox width={9}><Text bold color={palette.text} wrap="truncate">{quote.symbol.slice(0, 8)}</Text></InkBox>
          <InkBox width={15}><Text color={palette.text}>{formatCoinPrice(quote.price)}</Text></InkBox>
          <InkBox width={10}>
            <Text color={changeColor(quote.changePercent24h)}>{quote.changePercent24h === null ? 'N/A' : formatChange(quote.changePercent24h)}</Text>
          </InkBox>
          <InkBox width={11}><Text color={palette.textSecondary}>{formatLargeNumber(quote.marketCap)}</Text></InkBox>
          <Text color={palette.textTertiary}>{quote.name.slice(0, 17)}</Text>
        </PanelRow>
      ))}
      <Section>
        <PanelRow>
          <Text color={palette.textTertiary}>Type 'c BTC' for a profile</Text>
        </PanelRow>
      </Section>
    </Panel>
  );
}

export function CryptoProfileView({ profile }: { profile: CryptoProfile }): React.ReactElement {
  const change = (percent: number | null) => (percent === null ? 'N/A' : formatChange(percent));

  return (
    <Panel width={72} title={profile.symbol}>
      <PanelRow>
        <Text color={palette.text}>
          {profile.name}
          <Text color={palette.textTertiary}>  Rank {profile.rank ?? 'N/A'}</Text>
        </Text>
      </PanelRow>
      <PanelRow>
        <Text bold color={palette.text}>
          {formatCoinPrice(profile.price)}
          <Text bold={false} color={changeColor(profile.changePercent24h)}>  {change(profile.changePercent24h)} today</Text>
        </Text>
      </PanelRow>
      <Section title="Market">
        <PanelRow>
          <MetricGrid
            metrics={[
              { label: 'Market Cap', value: formatLargeNumber(profile.marketCap) },
              { label: 'Volume (24h)', value: formatLargeNumber(profile.volume24h) },
              { label: '24h High', value: formatCoinPrice(profile.high24h) },
              { label: '24h Low', value: formatCoinPrice(profile.low24h) },
              { label: 'All-Time High', value: formatCoinPrice(profile.ath) },
              { label: 'From High', value: change(profile.athChangePercent) },
              { label: 'In Circulation', value: formatLargeNumber(profile.circulatingSupply) },
              { label: 'Max Supply', value: profile.maxSupply === null ? 'No limit' : formatLargeNumber(profile.maxSupply) },
            ]}
          />
        </PanelRow>
      </Section>
      <Section title="Performance">
        <PanelRow>
          <MetricGrid
            metrics={[
              { label: '7 Days', value: change(profile.changePercent7d), color: changeColor(profile.changePercent7d) },
              { label: '30 Days', value: change(profile.changePercent30d), color: changeColor(profile.changePercent30d) },
              { label: '1 Year', value: change(profile.changePercent1y), color: changeColor(profile.changePercent1y) },
            ]}
          />
        </PanelRow>
      </Section>
    </Panel>
  );
}
