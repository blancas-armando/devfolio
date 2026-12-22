/**
 * Alert Triggers
 * Turns price moves and earnings dates of the user's stocks into alerts, once each
 */

import { getWatchlist } from '../db/watchlist.js';
import { getHoldings } from '../db/portfolio.js';
import { getQuotes, getEventsCalendar } from '../services/market.js';
import { formatMoney } from '../utils/format.js';
import { describePriceDay } from '../utils/priceDay.js';
import type { Quote } from '../types/index.js';
import { createAlert, getAlertConfig, getTodayAlertCount, wasAlerted } from './store.js';
import type { Alert, AlertConfig, AlertSeverity, AlertType } from './types.js';

const DAY_MS = 24 * 60 * 60 * 1000;

type NewAlert = {
  type: AlertType;
  severity: AlertSeverity;
  symbol: string;
  title: string;
  message: string;
  /** Names the event, so it is never reported twice */
  occurrence: string;
  data: Record<string, unknown>;
  expiresAt?: Date;
};

// ═══════════════════════════════════════════════════════════════════════════
// Price Moves
// ═══════════════════════════════════════════════════════════════════════════

/** One type per move, so a drop of a watched stock is not also a watchlist event */
function moveType(percent: number, isWatched: boolean, config: AlertConfig): AlertType | null {
  if (percent <= -config.priceDropThreshold) return 'price_drop';
  if (percent >= config.priceSpikeThreshold) return 'price_spike';
  if (isWatched && percent >= config.priceDropThreshold) return 'watchlist_event';
  return null;
}

function moveSeverity(percent: number): AlertSeverity {
  if (percent <= -10) return 'critical';
  if (percent <= -7) return 'warning';
  return 'info';
}

function describeMove(quote: Quote, isWatched: boolean, isHolding: boolean, config: AlertConfig): NewAlert[] {
  const { symbol, price, change, changePercent } = quote;
  const type = moveType(changePercent, isWatched, config);
  // An outage brings back prices saved earlier, and those are old news
  if (!type || quote.cachedAt) return [];

  const direction = changePercent > 0 ? 'up' : 'down';
  const percent = Math.abs(changePercent);
  const day = describePriceDay(quote);
  const move = `${direction} ${percent.toFixed(2)}%`;
  const cost = formatMoney(price, quote.currency);
  // The close a move started from stays the same until the next trading day
  const previousClose = (price - change).toFixed(4);

  return [{
    type,
    severity: moveSeverity(changePercent),
    symbol,
    title: `${symbol} ${direction} ${percent.toFixed(1)}%`,
    message: day === undefined || day === 'today'
      ? `${symbol} is ${move}${day ? ' today' : ''} at ${cost}`
      : `${symbol} was ${move} at the ${day}, ${cost}`,
    occurrence: `${direction} from ${previousClose}`,
    data: { price, changePercent, isHolding },
  }];
}

// ═══════════════════════════════════════════════════════════════════════════
// Earnings
// ═══════════════════════════════════════════════════════════════════════════

// Dates rarely change, and Yahoo needs one request per stock
const EARNINGS_CHECK_MS = 6 * 60 * 60 * 1000;
let earningsCheckedAt = 0;

const toDay = (date: Date): string => date.toISOString().slice(0, 10);

async function findEarnings(symbols: string[], config: AlertConfig): Promise<NewAlert[]> {
  if (Date.now() - earningsCheckedAt < EARNINGS_CHECK_MS) return [];
  const { earnings } = await getEventsCalendar(symbols);
  earningsCheckedAt = Date.now();

  return earnings.flatMap(({ symbol, date }) => {
    const day = toDay(date);
    const daysUntil = (Date.parse(day) - Date.parse(toDay(new Date()))) / DAY_MS;
    if (daysUntil > config.earningsLookAheadDays) return [];

    const longDate = date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
    return [{
      type: 'earnings_soon' as const,
      severity: daysUntil <= 1 ? 'warning' as const : 'info' as const,
      symbol,
      title: `${symbol} earnings on ${longDate}`,
      message: `${symbol} reports earnings on ${longDate}`,
      occurrence: `earnings on ${day}`,
      data: { date: day, daysUntil },
      expiresAt: date,
    }];
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Check
// ═══════════════════════════════════════════════════════════════════════════

/** Look at every watched or held stock and save the alerts that are new */
export async function findNewAlerts(): Promise<Alert[]> {
  const config = getAlertConfig();
  const watched = getWatchlist();
  const held = getHoldings().map(holding => holding.symbol);
  const symbols = [...new Set([...watched, ...held])];
  if (!config.enabled || symbols.length === 0) return [];

  const quotes = await getQuotes(symbols);
  const moves = quotes.flatMap(quote =>
    describeMove(quote, watched.includes(quote.symbol), held.includes(quote.symbol), config)
  );
  const candidates = [...moves, ...await findEarnings(symbols, config)];

  const isEnabled = (type: AlertType): boolean =>
    config.conditions.some(condition => condition.type === type && condition.enabled);

  return candidates
    .filter(({ type, symbol, occurrence }) => isEnabled(type) && !wasAlerted(symbol, occurrence))
    .slice(0, Math.max(0, config.maxAlertsPerDay - getTodayAlertCount()))
    .map(({ type, severity, symbol, title, message, occurrence, data, expiresAt }) =>
      createAlert(type, severity, title, message, { symbol, data: { ...data, occurrence }, expiresAt })
    );
}
