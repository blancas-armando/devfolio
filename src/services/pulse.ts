/**
 * Market Pulse Service
 * Real-time market snapshot with alerts and AI analysis
 */

import { MARKET_OUTAGE, yahooFinance } from './market/client.js';
import { complete, isAIAvailable } from '../ai/client.js';
import { usesOnlyChatGPT } from '../ai/config.js';
import { explainMissingAnswer, SHORT_ANSWER_TIMEOUT_MS } from '../ai/errors.js';
import { MARKET_PULSE_PROMPT } from '../ai/promptLibrary.js';
import {
  getMarketOverview,
  getNewsFeed,
  getQuotes,
  type MarketOverview,
  type IndexQuote,
  type SectorPerformance,
  type MarketMover,
} from './market.js';
import { getPulseConfig, type PulseConfig } from '../db/config.js';
import { getHoldings } from '../db/portfolio.js';
import { getWatchlist } from '../db/watchlist.js';
import type { Quote } from '../types/index.js';
import { describeVix, formatChange, formatMoney } from '../utils/format.js';

// ═══════════════════════════════════════════════════════════════════════════
// Pulse Alert Types
// ═══════════════════════════════════════════════════════════════════════════

export type AlertSeverity = 'critical' | 'warning' | 'info' | 'positive';

export interface PulseAlert {
  severity: AlertSeverity;
  category: 'index' | 'volatility' | 'sector' | 'mover';
  title: string;
  detail: string;
}

export type MarketStatus = 'pre-market' | 'open' | 'after-hours' | 'closed';

export interface FuturesQuote {
  symbol: string;
  name: string;
  price: number;
  changePercent: number;
}

export interface WatchlistItem {
  symbol: string;
  price: number;
  changePercent: number;
}

export interface MarketPulse {
  marketStatus: MarketStatus;
  indices: IndexQuote[];
  vix: number | null;
  breadth: MarketOverview['breadth'];
  topSectors: SectorPerformance[];
  bottomSectors: SectorPerformance[];
  topMovers: MarketMover[];
  topHeadline: string | null;
  futures: FuturesQuote[] | null;
  dxy: { price: number; changePercent: number } | null;
  watchlistSnapshot: WatchlistItem[];
  alerts: PulseAlert[];
  aiTake: string | null;
  /** Why there is no AI take, when one was expected */
  aiError?: string;
  asOfDate: Date;
  config: PulseConfig;
}

// ═══════════════════════════════════════════════════════════════════════════
// Alert Detection
// ═══════════════════════════════════════════════════════════════════════════

function detectAlerts(overview: MarketOverview, ownQuotes: Quote[], config: PulseConfig): PulseAlert[] {
  const alerts: PulseAlert[] = [];

  // Check index movements
  for (const index of overview.indices) {
    if (index.changePercent <= -config.indexDropThreshold) {
      alerts.push({
        severity: index.changePercent <= -3 ? 'critical' : 'warning',
        category: 'index',
        title: `${index.name} down ${Math.abs(index.changePercent).toFixed(1)}%`,
        detail: `Trading at ${index.price.toLocaleString()}`,
      });
    } else if (index.changePercent >= config.indexRiseThreshold) {
      alerts.push({
        severity: 'positive',
        category: 'index',
        title: `${index.name} up ${index.changePercent.toFixed(1)}%`,
        detail: `Trading at ${index.price.toLocaleString()}`,
      });
    }
  }

  // Check VIX
  if (overview.vix !== null && overview.vix >= config.vixThreshold) {
    const severity: AlertSeverity = overview.vix >= 30 ? 'critical' : overview.vix >= 25 ? 'warning' : 'info';
    alerts.push({
      severity,
      category: 'volatility',
      title: `VIX at ${overview.vix.toFixed(1)}`,
      detail: `Your alert level is ${config.vixThreshold}`,
    });
  }

  // Check sector rotation
  if (config.showSectors && overview.sectors.length >= 2) {
    const topSector = overview.sectors[0];
    const bottomSector = overview.sectors[overview.sectors.length - 1];
    const spread = topSector.changePercent - bottomSector.changePercent;

    if (spread >= 2) {
      alerts.push({
        severity: 'info',
        category: 'sector',
        title: 'Sector rotation detected',
        detail: `${topSector.name} ${formatChange(topSector.changePercent)}, ${bottomSector.name} ${formatChange(bottomSector.changePercent)}`,
      });
    }
  }

  // Check the user's own stocks. An outage brings back saved prices, and those are old news.
  for (const { symbol, price, currency, changePercent, cachedAt } of ownQuotes) {
    if (!cachedAt && Math.abs(changePercent) >= config.moverThreshold) {
      alerts.push({
        severity: changePercent > 0 ? 'positive' : 'warning',
        category: 'mover',
        title: `${symbol} ${formatChange(changePercent)}`,
        detail: `Trading at ${formatMoney(price, currency)}`,
      });
    }
  }

  // Sort by severity
  const severityOrder: Record<AlertSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
    positive: 3,
  };
  alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return alerts;
}

// ═══════════════════════════════════════════════════════════════════════════
// AI Analysis
// ═══════════════════════════════════════════════════════════════════════════

function formatPulseDataForAI(pulse: MarketPulse): string {
  const lines: string[] = [];

  lines.push(`CURRENT MARKET STATE (${pulse.marketStatus}):`);

  // Indices
  lines.push('\nIndices:');
  for (const idx of pulse.indices) {
    lines.push(
      `  ${idx.name}: ${idx.price.toLocaleString()} (${idx.changePercent >= 0 ? '+' : ''}${idx.changePercent.toFixed(2)}%)`
    );
  }

  // Futures (pre-market)
  if (pulse.futures && pulse.futures.length > 0) {
    lines.push('\nFutures:');
    for (const f of pulse.futures) {
      lines.push(`  ${f.name}: ${f.changePercent >= 0 ? '+' : ''}${f.changePercent.toFixed(2)}%`);
    }
  }

  // VIX and DXY
  if (pulse.vix !== null) {
    lines.push(`\nVIX: ${pulse.vix.toFixed(1)} (${describeVix(pulse.vix)})`);
  }
  if (pulse.dxy) {
    lines.push(
      `DXY (Dollar): ${pulse.dxy.price.toFixed(2)} (${pulse.dxy.changePercent >= 0 ? '+' : ''}${pulse.dxy.changePercent.toFixed(2)}%)`
    );
  }

  // Breadth
  lines.push(`\nBreadth: ${pulse.breadth.advancing} advancing, ${pulse.breadth.declining} declining of ${pulse.breadth.total} large companies`);

  // Sectors
  if (pulse.topSectors.length > 0) {
    lines.push('\nTop Sectors:');
    for (const sec of pulse.topSectors) {
      lines.push(`  ${sec.name}: ${sec.changePercent >= 0 ? '+' : ''}${sec.changePercent.toFixed(2)}%`);
    }
  }
  if (pulse.bottomSectors.length > 0) {
    lines.push('\nBottom Sectors:');
    for (const sec of pulse.bottomSectors) {
      lines.push(`  ${sec.name}: ${sec.changePercent >= 0 ? '+' : ''}${sec.changePercent.toFixed(2)}%`);
    }
  }

  // Top movers
  if (pulse.topMovers.length > 0) {
    lines.push('\nTop Movers:');
    for (const m of pulse.topMovers) {
      lines.push(`  ${m.symbol}: ${m.changePercent >= 0 ? '+' : ''}${m.changePercent.toFixed(1)}%`);
    }
  }

  // Top headline
  if (pulse.topHeadline) {
    lines.push(`\nTop Headline: ${pulse.topHeadline}`);
  }

  return lines.join('\n');
}

// Using MARKET_PULSE_PROMPT from promptLibrary.js

async function generateAITake(pulse: MarketPulse): Promise<Pick<MarketPulse, 'aiTake' | 'aiError'>> {
  // Someone whose ChatGPT sign-in ended should hear about it, so ask anyway and show the error
  if (!isAIAvailable() && !usesOnlyChatGPT()) return { aiTake: null };

  try {
    const response = await complete(
      {
        messages: [
          { role: 'system', content: MARKET_PULSE_PROMPT },
          { role: 'user', content: formatPulseDataForAI(pulse) },
        ],
        maxTokens: 100,
        temperature: 0.7,
        signal: AbortSignal.timeout(SHORT_ANSWER_TIMEOUT_MS),
      },
      'summary'
    );

    return { aiTake: response.content?.trim() || null };
  } catch (error) {
    return { aiTake: null, aiError: explainMissingAnswer(error) };
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Market Status, Futures and the Dollar
// ═══════════════════════════════════════════════════════════════════════════

type OtherQuotes = Pick<MarketPulse, 'marketStatus' | 'futures' | 'dxy'>;

/** Yahoo knows holidays and early closes; between its late and early sessions it says PREPRE or POSTPOST */
function toMarketStatus(marketState: string | undefined): MarketStatus {
  switch (marketState) {
    case 'PRE': return 'pre-market';
    case 'REGULAR': return 'open';
    case 'POST': return 'after-hours';
    default: return 'closed';
  }
}

const FUTURES = [
  { symbol: 'ES=F', shortSymbol: 'ES', name: 'S&P Futures' },
  { symbol: 'NQ=F', shortSymbol: 'NQ', name: 'Nasdaq Futures' },
];

async function getOtherQuotes(): Promise<OtherQuotes> {
  const quotes = await yahooFinance.quote(['SPY', 'DX-Y.NYB', ...FUTURES.map(({ symbol }) => symbol)])
    .catch(() => { throw new Error(MARKET_OUTAGE); });
  const find = (symbol: string) => quotes.find(quote => quote.symbol === symbol);

  const marketStatus = toMarketStatus(find('SPY')?.marketState);
  const futures = FUTURES.flatMap(({ symbol, shortSymbol, name }) => {
    const { regularMarketPrice: price, regularMarketChangePercent: changePercent } = find(symbol) ?? {};
    return price && changePercent !== undefined ? { symbol: shortSymbol, name, price, changePercent } : [];
  });
  const dollar = find('DX-Y.NYB');

  return {
    marketStatus,
    futures: marketStatus === 'pre-market' ? futures : null,
    dxy: dollar?.regularMarketPrice
      ? { price: dollar.regularMarketPrice, changePercent: dollar.regularMarketChangePercent ?? 0 }
      : null,
  };
}

/** Quotes of every stock the user watches or owns, once each */
async function getOwnQuotes(watchlist: string[]): Promise<Quote[]> {
  const owned = getHoldings().map(holding => holding.symbol);
  return getQuotes([...new Set([...watchlist, ...owned])]).catch(() => []);
}

async function getTopHeadline(): Promise<string | null> {
  try {
    const news = await getNewsFeed();
    if (news.length === 0) return null;
    return news[0].title;
  } catch {
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Pulse Function
// ═══════════════════════════════════════════════════════════════════════════

export async function getMarketPulse(): Promise<MarketPulse> {
  const config = getPulseConfig();
  const watchlist = getWatchlist();

  const [overview, topHeadline, otherQuotes, ownQuotes] = await Promise.all([
    getMarketOverview(),
    getTopHeadline(),
    getOtherQuotes(),
    getOwnQuotes(watchlist),
  ]);

  const topMovers = [...overview.gainers, ...overview.losers]
    .sort((a, b) => Math.abs(b.changePercent) - Math.abs(a.changePercent))
    .slice(0, config.topMoversCount);

  const pulse: MarketPulse = {
    ...otherQuotes,
    indices: overview.indices,
    vix: overview.vix,
    breadth: overview.breadth,
    // On a day when nearly every sector moves the same way, one of these has fewer than three
    topSectors: overview.sectors.filter(sector => sector.changePercent > 0).slice(0, 3),
    bottomSectors: overview.sectors.filter(sector => sector.changePercent < 0).slice(-3).reverse(),
    topMovers,
    topHeadline,
    watchlistSnapshot: ownQuotes.filter(quote => watchlist.includes(quote.symbol)),
    alerts: detectAlerts(overview, ownQuotes, config),
    aiTake: null,
    asOfDate: overview.asOfDate,
    config,
  };

  return { ...pulse, ...(await generateAITake(pulse)) };
}
