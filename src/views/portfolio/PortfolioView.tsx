/**
 * PortfolioView Component
 *
 * Displays the user's portfolio with holdings and gains.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { Portfolio, Holding } from '../../types/index.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { formatMoney, formatPercent, majorCurrency } from '../../utils/format.js';
import { changeDay, inMajorUnit, todaysPercent, totalsByCurrency, type CurrencyTotal } from '../../utils/portfolioTotals.js';

export interface PortfolioViewProps {
  portfolio: Portfolio;
}

const PANEL_WIDTH = 78;
const COLUMNS = { symbol: 11, shares: 11, price: 13, value: 15, today: 13 };

/** A gain or loss with its arrow and colour */
function Gain({ percent, amount }: { percent: number; amount?: string }): React.ReactElement {
  const isUp = percent >= 0;
  return (
    <Text color={isUp ? semantic.positive : semantic.negative}>
      {isUp ? symbols.arrowUp : symbols.arrowDown}{' '}
      {amount === undefined ? formatPercent(percent) : `${amount} (${formatPercent(percent)})`}
    </Text>
  );
}

/** Lined up under each other in the summary */
const SUMMARY_LABEL_WIDTH = 14;

const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

function HeaderRow({ day }: { day: string }): React.ReactElement {
  return (
    <PanelRow>
      <InkBox width={COLUMNS.symbol}><Text color={palette.textTertiary}>Symbol</Text></InkBox>
      <InkBox width={COLUMNS.shares}><Text color={palette.textTertiary}>Shares</Text></InkBox>
      <InkBox width={COLUMNS.price}><Text color={palette.textTertiary}>Price</Text></InkBox>
      <InkBox width={COLUMNS.value}><Text color={palette.textTertiary}>Value</Text></InkBox>
      <InkBox width={COLUMNS.today}><Text color={palette.textTertiary}>{capitalize(day)}</Text></InkBox>
      <Text color={palette.textTertiary}>Total</Text>
    </PanelRow>
  );
}

/** All holdings, when they share one currency */
function Summary({ total, day }: { total: CurrencyTotal; day: string }): React.ReactElement {
  const { currency, value, gain, gainPercent, today } = total;
  return (
    <>
      <PanelRow>
        <Text color={palette.textTertiary}>{'Total Value:'.padEnd(SUMMARY_LABEL_WIDTH)}</Text>
        <Text bold color={palette.text}>{formatMoney(value, currency)}</Text>
      </PanelRow>
      {today && (
        <PanelRow>
          <Text color={palette.textTertiary}>{`${capitalize(day)}:`.padEnd(SUMMARY_LABEL_WIDTH)}</Text>
          <Gain percent={today.percent} amount={formatMoney(today.change, currency)} />
        </PanelRow>
      )}
      <PanelRow>
        <Text color={palette.textTertiary}>{'Total Gain:'.padEnd(SUMMARY_LABEL_WIDTH)}</Text>
        <Gain percent={gainPercent} amount={formatMoney(gain, currency)} />
      </PanelRow>
    </>
  );
}

/** One currency of several, lined up with the holdings above it */
function TotalRow({ total }: { total: CurrencyTotal }): React.ReactElement {
  const { currency, value, gainPercent, today } = total;
  return (
    <PanelRow>
      <InkBox width={COLUMNS.symbol + COLUMNS.shares + COLUMNS.price}>
        <Text color={palette.textTertiary}>{currency}</Text>
      </InkBox>
      <InkBox width={COLUMNS.value}>
        <Text bold color={palette.text}>{formatMoney(value, currency)}</Text>
      </InkBox>
      <InkBox width={COLUMNS.today}>
        {today ? <Gain percent={today.percent} /> : <Text color={palette.textTertiary}>N/A</Text>}
      </InkBox>
      <Gain percent={gainPercent} />
    </PanelRow>
  );
}

function HoldingRow({ holding }: { holding: Holding }): React.ReactElement {
  const { symbol, shares, currentPrice, value, dayChange, gainPercent, currency = 'USD' } = holding;

  return (
    <PanelRow>
      <InkBox width={COLUMNS.symbol}>
        <Text bold color={palette.text}>{symbol}</Text>
      </InkBox>
      <InkBox width={COLUMNS.shares}>
        <Text color={palette.textSecondary}>{shares.toLocaleString('en-US', { maximumFractionDigits: 4 })}</Text>
      </InkBox>
      {currentPrice === undefined || value === undefined ? (
        <Text color={semantic.warning}>price unavailable</Text>
      ) : (
        <>
          <InkBox width={COLUMNS.price}>
            <Text color={palette.text}>{formatMoney(currentPrice, currency)}</Text>
          </InkBox>
          <InkBox width={COLUMNS.value}>
            <Text color={palette.textSecondary}>{formatMoney(inMajorUnit(value, currency), majorCurrency(currency))}</Text>
          </InkBox>
          <InkBox width={COLUMNS.today}>
            {dayChange === undefined
              ? <Text color={palette.textTertiary}>N/A</Text>
              : <Gain percent={todaysPercent(value, dayChange)} />}
          </InkBox>
          {gainPercent === undefined
            ? <Text color={palette.textTertiary}>N/A</Text>
            : <Gain percent={gainPercent} />}
        </>
      )}
    </PanelRow>
  );
}

// Empty state component
function EmptyPortfolio(): React.ReactElement {
  return (
    <Panel width={60} title="Portfolio">
      <PanelRow>
        <Text color={palette.info}>Your portfolio is empty</Text>
      </PanelRow>
      <PanelRow><Text> </Text></PanelRow>
      <PanelRow>
        <Text color={palette.textTertiary}>Type what you own, in either way:</Text>
      </PanelRow>
      <PanelRow>
        <InkBox marginLeft={2}>
          <Text color={semantic.command}>add 5 shares of MSFT at $420</Text>
        </InkBox>
      </PanelRow>
      <PanelRow>
        <InkBox marginLeft={2}>
          <Text color={semantic.command}>bought 10 AAPL at 150</Text>
        </InkBox>
      </PanelRow>
      <PanelRow><Text> </Text></PanelRow>
      <PanelRow>
        <Text color={palette.textTertiary}>This works without AI. To only follow a price: </Text>
        <Text color={semantic.command}>add AAPL</Text>
      </PanelRow>
    </Panel>
  );
}

export function PortfolioView({ portfolio }: PortfolioViewProps): React.ReactElement {
  if (portfolio.holdings.length === 0) {
    return <EmptyPortfolio />;
  }

  const unpriced = portfolio.holdings.filter(holding => holding.currentPrice === undefined);
  const totals = totalsByCurrency(portfolio.holdings);
  const day = changeDay(portfolio.holdings);

  return (
    <Panel width={PANEL_WIDTH} title="Portfolio">
      {/* Summary */}
      {totals.length === 1 && <Summary total={totals[0]} day={day} />}
      {unpriced.length > 0 && (
        <PanelRow>
          <Text color={semantic.warning}>
            {unpriced.length === portfolio.holdings.length
              ? "Prices aren't available right now. Try again in a minute."
              : `No price for ${unpriced.map(holding => holding.symbol).join(', ')}, so the totals leave it out.`}
          </Text>
        </PanelRow>
      )}

      {/* Holdings */}
      <Section title="Holdings">
        <HeaderRow day={day} />
        {portfolio.holdings.map((holding) => (
          <HoldingRow key={holding.id ?? holding.symbol} holding={holding} />
        ))}
      </Section>
      {totals.length > 1 && (
        <Section title="Totals by currency">
          {totals.map(total => <TotalRow key={total.currency} total={total} />)}
        </Section>
      )}
    </Panel>
  );
}

export default PortfolioView;
