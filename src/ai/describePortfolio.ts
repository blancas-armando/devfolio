import { getPortfolio } from '../db/portfolio.js';
import type { Holding } from '../types/index.js';
import { formatMoney, formatPercent, majorCurrency } from '../utils/format.js';
import { changeDay, inMajorUnit, todaysPercent, totalsByCurrency } from '../utils/portfolioTotals.js';

const describeGain = (amount: number, percent: number, currency: string): string =>
  `${formatMoney(amount, currency)} (${formatPercent(percent)})`;

/** Names the day when it is known not to be today, so the AI doesn't call Friday's gain today's */
const gainKey = (day = 'today'): string => (day === 'today' ? 'gainToday' : `gain (${day})`);

function describeHolding({ symbol, shares, costBasis, currentPrice, value, gain, gainPercent, dayChange, priceDay, currency = 'USD' }: Holding): object {
  const paid = { symbol, shares, paidPerShare: formatMoney(costBasis, currency) };
  if (currentPrice === undefined || value === undefined) return { ...paid, price: 'unavailable right now' };

  const unit = majorCurrency(currency);
  return {
    ...paid,
    price: formatMoney(currentPrice, currency),
    value: formatMoney(inMajorUnit(value, currency), unit),
    [gainKey(priceDay)]: dayChange === undefined ? 'unknown' : describeGain(inMajorUnit(dayChange, currency), todaysPercent(value, dayChange), unit),
    gainSinceBought: describeGain(inMajorUnit(gain ?? 0, currency), gainPercent ?? 0, unit),
  };
}

/** The portfolio as text with units, because the AI has read a loss of 162 dollars as 162 percent */
export async function describePortfolio(): Promise<object> {
  const { holdings } = await getPortfolio();
  return {
    holdings: holdings.map(describeHolding),
    totals: totalsByCurrency(holdings).map(({ currency, value, gain, gainPercent, today }) => ({
      currency,
      value: formatMoney(value, currency),
      [gainKey(changeDay(holdings.filter(holding => majorCurrency(holding.currency ?? 'USD') === currency)))]: today ? describeGain(today.change, today.percent, currency) : 'unknown',
      gainSinceBought: describeGain(gain, gainPercent, currency),
    })),
  };
}
