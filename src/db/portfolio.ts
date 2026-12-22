import { getDb } from './index.js';
import { fromDbTime } from './time.js';
import { getQuotes } from '../services/market.js';
import type { Holding, Portfolio } from '../types/index.js';
import { describePriceDay } from '../utils/priceDay.js';

interface HoldingRow {
  id: number;
  symbol: string;
  shares: number;
  cost_basis: number;
}

interface RawHoldingRow {
  id: number;
  symbol: string;
  shares: number;
  cost_basis: number;
  added_at: string;
}

export interface RawHolding {
  id: number;
  symbol: string;
  shares: number;
  costBasis: number;
  addedAt: Date;
}

export function getHoldings(): Holding[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, symbol, shares, cost_basis FROM holdings ORDER BY symbol')
    .all() as HoldingRow[];

  return rows.map((r) => ({
    id: r.id,
    symbol: r.symbol,
    shares: r.shares,
    costBasis: r.cost_basis,
  }));
}

/**
 * Get raw holdings with timestamps for export
 */
export function getPortfolioRaw(): RawHolding[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, symbol, shares, cost_basis, added_at FROM holdings ORDER BY symbol')
    .all() as RawHoldingRow[];

  return rows.map((r) => ({
    id: r.id,
    symbol: r.symbol,
    shares: r.shares,
    costBasis: r.cost_basis,
    addedAt: fromDbTime(r.added_at),
  }));
}

export function addHolding(
  symbol: string,
  shares: number,
  costBasis: number
): Holding {
  const db = getDb();
  const result = db
    .prepare('INSERT INTO holdings (symbol, shares, cost_basis) VALUES (?, ?, ?)')
    .run(symbol.toUpperCase(), shares, costBasis);

  return {
    id: result.lastInsertRowid as number,
    symbol: symbol.toUpperCase(),
    shares,
    costBasis,
  };
}

export function removeHolding(id: number): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM holdings WHERE id = ?').run(id);
  return result.changes > 0;
}

/** Remove every holding of a symbol, bought at once or in parts, and return what was removed */
export function removeHoldingsOf(symbol: string): Holding[] {
  const removed = getHoldings().filter(holding => holding.symbol === symbol);
  getDb().prepare('DELETE FROM holdings WHERE symbol = ?').run(symbol);
  return removed;
}

/** How many shares of a symbol are owned, bought at once or in parts */
export function sharesOwned(symbol: string): number {
  const total = getHoldings().filter(holding => holding.symbol === symbol).reduce((sum, { shares }) => sum + shares, 0);
  return Number(total.toFixed(8));
}

/** Fractions of a share don't add up exactly, so less than this is nothing */
const NO_SHARES = 1e-8;

/** Take out sold shares, the ones bought first going first. False, with nothing changed, when there are fewer */
export function sellShares(symbol: string, shares: number): boolean {
  if (shares > sharesOwned(symbol) + NO_SHARES) return false;

  const db = getDb();
  const holdings = db
    .prepare('SELECT id, symbol, shares, cost_basis FROM holdings WHERE symbol = ? ORDER BY added_at, id')
    .all(symbol) as HoldingRow[];

  db.transaction(() => {
    let toSell = shares;
    for (const holding of holdings) {
      const kept = holding.shares - Math.min(holding.shares, toSell);
      toSell -= holding.shares - kept;
      if (kept > NO_SHARES) updateHolding(holding.id, kept, holding.cost_basis);
      else removeHolding(holding.id);
    }
  })();
  return true;
}

export function updateHolding(
  id: number,
  shares: number,
  costBasis: number
): boolean {
  const db = getDb();
  const result = db
    .prepare('UPDATE holdings SET shares = ?, cost_basis = ? WHERE id = ?')
    .run(shares, costBasis, id);
  return result.changes > 0;
}

export async function getPortfolio(): Promise<Portfolio> {
  const holdings = getHoldings();

  if (holdings.length === 0) {
    return {
      holdings: [],
      totalValue: 0,
      totalCost: 0,
      totalGain: 0,
      totalGainPercent: 0,
    };
  }

  const symbols = [...new Set(holdings.map((h) => h.symbol))];
  // Holdings are still worth showing when prices can't be loaded
  const quotes = await getQuotes(symbols).catch(() => []);
  const quoteMap = new Map(quotes.map((q) => [q.symbol, q]));

  let totalValue = 0;
  let totalCost = 0;

  const enrichedHoldings = holdings.map((h) => {
    const quote = quoteMap.get(h.symbol);
    // Without a price the holding stays out of the totals, or it would look like a total loss
    if (!quote) return h;

    const value = quote.price * h.shares;
    const cost = h.costBasis * h.shares;
    const gain = value - cost;
    const gainPercent = cost > 0 ? (gain / cost) * 100 : 0;

    totalValue += value;
    totalCost += cost;

    return {
      ...h,
      currentPrice: quote.price,
      value,
      gain,
      gainPercent,
      currency: quote.currency,
      // An old saved price says nothing about today
      dayChange: quote.isStale ? undefined : quote.change * h.shares,
      priceDay: describePriceDay(quote),
    };
  });

  const totalGain = totalValue - totalCost;
  const totalGainPercent = totalCost > 0 ? (totalGain / totalCost) * 100 : 0;

  return {
    holdings: enrichedHoldings,
    totalValue,
    totalCost,
    totalGain,
    totalGainPercent,
  };
}
