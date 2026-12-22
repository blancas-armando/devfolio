/**
 * Options Views
 *
 * An overview of a stock's options and the chain around its price.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { nearPrice, type OptionsChain, type OptionsContract, type OptionsOverview } from '../../services/options.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { formatCurrency } from '../../utils/format.js';

function Row({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <PanelRow>
      <InkBox width={24}>
        <Text color={palette.textTertiary}>{label}</Text>
      </InkBox>
      <Text color={palette.text}>{value}</Text>
    </PanelRow>
  );
}

function formatVolatility(percent: number | null): string {
  return percent === null ? 'N/A' : `${percent.toFixed(1)}% near the stock price`;
}

export function OptionsOverviewView({ overview }: { overview: OptionsOverview }): React.ReactElement {
  return (
    <Panel width={72} title={`${overview.symbol} Options`}>
      <Row label="Stock price" value={formatCurrency(overview.underlyingPrice)} />
      <Section title={`Nearest expiry, ${overview.nearestExpiry}`}>
        <Row label="Call volume" value={overview.totalCallVolume.toLocaleString('en-US')} />
        <Row label="Put volume" value={overview.totalPutVolume.toLocaleString('en-US')} />
        <Row label="Puts per call" value={overview.putCallRatio?.toFixed(2) ?? 'N/A'} />
        <Row label="Implied volatility" value={formatVolatility(overview.avgImpliedVolatility)} />
      </Section>
      {overview.unusualActivity.length > 0 && (
        <Section title="Unusual activity">
          {overview.unusualActivity.map(item => (
            <PanelRow key={item.contractSymbol}>
              <InkBox width={16}>
                <Text color={item.type === 'call' ? semantic.positive : semantic.negative}>
                  {formatCurrency(item.strike)} {item.type}
                </Text>
              </InkBox>
              <Text color={palette.textTertiary}>
                {item.volume.toLocaleString('en-US')} traded, {item.volumeOIRatio.toFixed(1)}x the open contracts
              </Text>
            </PanelRow>
          ))}
        </Section>
      )}
      <Section>
        <PanelRow>
          <Text color={palette.textTertiary}>Type 'chain {overview.symbol}' for prices and other dates</Text>
        </PanelRow>
      </Section>
    </Panel>
  );
}

const STRIKES_SHOWN = 16;
const DATES_SHOWN = 6;
const COLUMNS = ['Bid', 'Ask', 'IV', 'Delta', 'Theta', 'Vega'];

/** Two decimals, never "-0.00", and "-" when unknown */
function formatCell(value: number | null | undefined): string {
  return value?.toFixed(2).replace(/^-(0\.00)$/, '$1') ?? '-';
}

function ContractRow({ contract }: { contract: OptionsContract }): React.ReactElement {
  const { bid, ask, impliedVolatility, greeks } = contract;
  const cells = [
    formatCell(bid),
    formatCell(ask),
    impliedVolatility === null ? '-' : `${(impliedVolatility * 100).toFixed(0)}%`,
    formatCell(greeks?.delta),
    formatCell(greeks?.theta),
    formatCell(greeks?.vega),
  ];

  return (
    <PanelRow>
      <InkBox width={12}>
        <Text color={contract.inTheMoney ? palette.accent : palette.text}>
          {formatCurrency(contract.strike)}{contract.inTheMoney ? '*' : ''}
        </Text>
      </InkBox>
      {cells.map((cell, i) => (
        <InkBox key={COLUMNS[i]} width={9}>
          <Text color={palette.textSecondary}>{cell}</Text>
        </InkBox>
      ))}
    </PanelRow>
  );
}

function UnlistedDate({ chain }: { chain: OptionsChain }): React.ReactElement {
  return (
    <Panel width={72} title={`${chain.symbol} Options Chain`}>
      <PanelRow>
        <Text color={semantic.warning}>No {chain.symbol} options expire on that date. These dates have options:</Text>
      </PanelRow>
      <PanelRow>
        <Text color={palette.text}>{chain.expirations.join('  ')}</Text>
      </PanelRow>
      <PanelRow>
        <Text color={palette.textTertiary}>Type 'chain {chain.symbol} {chain.expirations[0]}' to see one</Text>
      </PanelRow>
    </Panel>
  );
}

export function OptionsChainView({ chain }: { chain: OptionsChain }): React.ReactElement {
  const { expiry, underlyingPrice } = chain;
  if (!expiry) return <UnlistedDate chain={chain} />;

  const days = expiry.daysToExpiry === 0 ? 'today' : `${expiry.daysToExpiry} ${expiry.daysToExpiry === 1 ? 'day' : 'days'}`;
  const hasQuotes = [...expiry.calls, ...expiry.puts].some(contract => contract.ask !== null);
  const otherDates = chain.expirations.filter(date => date !== expiry.date).slice(0, DATES_SHOWN);

  return (
    <Panel width={72} title={`${chain.symbol} Options Chain`}>
      <Row label="Stock price" value={formatCurrency(underlyingPrice)} />
      <Row label="Expires" value={`${expiry.date} (${days})`} />
      {([['Calls', expiry.calls], ['Puts', expiry.puts]] as const).map(([title, contracts]) => (
        <Section key={title} title={title}>
          <PanelRow>
            <InkBox width={12}><Text color={palette.textTertiary}>Strike</Text></InkBox>
            {COLUMNS.map(column => (
              <InkBox key={column} width={9}><Text color={palette.textTertiary}>{column}</Text></InkBox>
            ))}
          </PanelRow>
          {nearPrice(contracts, underlyingPrice, STRIKES_SHOWN).map(contract => (
            <ContractRow key={contract.contractSymbol} contract={contract} />
          ))}
        </Section>
      ))}
      <Section>
        {!hasQuotes && (
          <PanelRow>
            <Text color={semantic.warning}>Nobody is quoting prices now. Try again when the market is open.</Text>
          </PanelRow>
        )}
        <PanelRow>
          <Text color={palette.textTertiary}>* in the money. Theta is per day, vega per point of volatility.</Text>
        </PanelRow>
        {otherDates.length > 0 && (
          <PanelRow>
            <Text color={palette.textTertiary}>Other dates: {otherDates.join(', ')}</Text>
          </PanelRow>
        )}
      </Section>
    </Panel>
  );
}
