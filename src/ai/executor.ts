import type { ToolName } from './tools.js';
import type { Quote, ToolResult } from '../types/index.js';
import type { CompanyProfile } from '../services/market.js';
import { getWatchlist, addToWatchlist, removeFromWatchlist } from '../db/watchlist.js';
import { addHolding, sellShares, sharesOwned } from '../db/portfolio.js';
import { describePortfolio } from './describePortfolio.js';
import { getCompanyProfile, getQuote, getNewsFeed, compareStocks, getEventsCalendar, getMarketOverview, findUnknownSymbols } from '../services/market.js';
import { getComps } from '../services/comps.js';
import { describeComps } from '../services/compsTable.js';
import { getOptionsOverview } from '../services/options.js';
import { getCryptoQuote } from '../services/crypto.js';
import { getETFProfile, compareETFs } from '../services/etf.js';
import { getRecentFilings } from '../services/sec.js';
import { readLatestFiling } from '../services/filingText.js';
import { formatLargeMoney, formatMoney, majorCurrency } from '../utils/format.js';
import { validateToolArgs, isValidToolName, type ToolArgs } from './schemas.js';

const PRICE_LISTS = ['historicalPrices', 'historicalData'];
const NOT_FOR_AI = [...PRICE_LISTS, 'description', 'website', 'employees', 'sharesOutstanding', 'floatShares'];

/** Keep results short, and leave out missing values so the AI can't read them as numbers */
function compact(data: object, leaveOut: string[]): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(data)
      .filter(([key, value]) => value != null && !leaveOut.includes(key))
      .map(([key, value]) => [key, typeof value === 'number' ? Number(value.toPrecision(6)) : value])
  );
}

const PER_SHARE = ['price', 'change', 'high52w', 'low52w', 'bookValue', 'dividendRate', 'targetPrice', 'targetHigh', 'targetLow'];
const COMPANY_VALUE = ['marketCap', 'enterpriseValue'];
const STATEMENT_TOTALS = [
  'revenue', 'grossProfit', 'ebitda', 'netIncome', 'freeCashFlow', 'operatingCashFlow', 'capitalExpenditures', 'totalCash', 'totalDebt',
];

/** A stock with its currency written into every amount, because the AI has read yen as dollars */
function describeStock(stock: Quote | CompanyProfile): Record<string, unknown> {
  const currency = stock.currency ?? 'USD';
  const statementCurrency = 'financialCurrency' in stock ? stock.financialCurrency : currency;

  const amounts = Object.entries(stock).map(([key, value]): [string, unknown] => {
    if (typeof value !== 'number') return [key, value];
    if (PER_SHARE.includes(key)) return [key, formatMoney(value, currency)];
    if (key === 'eps') return [key, formatMoney(value, majorCurrency(currency))];
    if (COMPANY_VALUE.includes(key)) return [key, formatLargeMoney(value, currency)];
    if (STATEMENT_TOTALS.includes(key)) return [key, formatLargeMoney(value, statementCurrency)];
    return [key, value];
  });
  return compact(Object.fromEntries(amounts), NOT_FOR_AI);
}

/** Models know names better than tickers, so a made-up symbol must not be saved */
async function requireKnown(symbols: string[], signal?: AbortSignal): Promise<void> {
  const unknown = await findUnknownSymbols(symbols);
  signal?.throwIfAborted();
  if (unknown.length > 0) throw new Error(`There is no symbol ${unknown.join(', ')}, so nothing was saved`);
}

/** Run a tool; a failure becomes an error the AI can explain instead of ending the chat */
export async function executeTool(
  name: ToolName,
  args: Record<string, unknown>,
  signal?: AbortSignal
): Promise<ToolResult> {
  try {
    return await runTool(name, args, signal);
  } catch (error) {
    return { name, result: { error: error instanceof Error ? error.message : 'The lookup failed' } };
  }
}

async function runTool(
  name: ToolName,
  args: Record<string, unknown>,
  signal?: AbortSignal
): Promise<ToolResult> {
  // Validate tool name
  if (!isValidToolName(name)) {
    return {
      name,
      result: { error: `Unknown tool: ${name}` },
    };
  }

  // Validate arguments with Zod
  const validation = validateToolArgs(name, args);
  if (!validation.success) {
    return {
      name,
      result: { error: validation.error },
    };
  }

  // Use validated args
  const validatedArgs = validation.data;

  switch (name) {
    case 'show_dashboard': {
      const watchlist = getWatchlist();
      const portfolio = await describePortfolio();
      return {
        name,
        result: { watchlist, portfolio },
        display: 'dashboard',
      };
    }

    case 'add_to_watchlist': {
      const { symbols } = validatedArgs as ToolArgs<'add_to_watchlist'>;
      await requireKnown(symbols, signal);
      const added = addToWatchlist(symbols);
      return {
        name,
        result: { added, watchlist: getWatchlist() },
        changed: added.length > 0 ? `added ${added.join(', ')} to your watchlist` : undefined,
        display: 'watchlist',
      };
    }

    case 'remove_from_watchlist': {
      const { symbols } = validatedArgs as ToolArgs<'remove_from_watchlist'>;
      const removed = removeFromWatchlist(symbols);
      return {
        name,
        result: { removed, watchlist: getWatchlist() },
        changed: removed.length > 0 ? `removed ${removed.join(', ')} from your watchlist` : undefined,
        display: 'watchlist',
      };
    }

    case 'lookup_stock': {
      const { symbol } = validatedArgs as ToolArgs<'lookup_stock'>;
      const stock = await getCompanyProfile(symbol) ?? await getQuote(symbol);
      return {
        name,
        result: stock ? describeStock(stock) : { error: `Could not find a price for ${symbol}` },
        display: 'stock',
      };
    }

    case 'get_options': {
      const { symbol } = validatedArgs as ToolArgs<'get_options'>;
      const overview = await getOptionsOverview(symbol);
      return {
        name,
        result: overview ? compact(overview, []) : { error: `Could not find options for ${symbol}` },
      };
    }

    case 'get_crypto': {
      const { symbol } = validatedArgs as ToolArgs<'get_crypto'>;
      const quote = await getCryptoQuote(symbol);
      return { name, result: quote ? compact(quote, []) : { error: `There is no coin called ${symbol}` } };
    }

    case 'add_holding': {
      const { symbol, shares, cost_basis } = validatedArgs as ToolArgs<'add_holding'>;
      await requireKnown([symbol], signal);
      const holding = addHolding(symbol, shares, cost_basis);
      const portfolio = await describePortfolio();
      return {
        name,
        result: { holding, portfolio },
        changed: `added ${shares} ${symbol} at ${cost_basis} to your portfolio`,
        display: 'portfolio',
      };
    }

    case 'sell_holding': {
      const { symbol, shares } = validatedArgs as ToolArgs<'sell_holding'>;
      if (!sellShares(symbol, shares)) {
        return { name, result: { error: `The portfolio has ${sharesOwned(symbol)} ${symbol}, so nothing was changed` } };
      }
      const sharesLeft = sharesOwned(symbol);
      return {
        name,
        result: { symbol, sold: shares, sharesLeft },
        changed: `took ${shares} ${symbol} out of your portfolio, ${sharesLeft} left`,
        display: 'portfolio',
      };
    }

    case 'show_portfolio': {
      const portfolio = await describePortfolio();
      return {
        name,
        result: portfolio,
        display: 'portfolio',
      };
    }

    case 'get_news': {
      const { symbol } = validatedArgs as ToolArgs<'get_news'>;
      const articles = await getNewsFeed(symbol ? [symbol] : []);
      return {
        name,
        result: { articles },
        display: 'news',
      };
    }

    case 'lookup_etf': {
      const { symbol } = validatedArgs as ToolArgs<'lookup_etf'>;
      const etf = await getETFProfile(symbol);
      if (!etf) {
        return {
          name,
          result: { error: `Could not find ETF: ${symbol}` },
        };
      }
      return {
        name,
        result: { symbol, etf: compact(etf, PRICE_LISTS) },
        display: 'etf',
      };
    }

    case 'compare_etfs': {
      const { symbols } = validatedArgs as ToolArgs<'compare_etfs'>;
      const etfs = await compareETFs(symbols);
      if (etfs.length === 0) {
        return {
          name,
          result: { error: `Could not find any of the specified ETFs: ${symbols.join(', ')}` },
        };
      }
      return {
        name,
        result: { symbols: etfs.map(e => e.symbol), etfs: etfs.map(e => compact(e, PRICE_LISTS)) },
        display: 'etf-compare',
      };
    }

    case 'get_comps': {
      const { symbol, peers } = validatedArgs as ToolArgs<'get_comps'>;
      const comps = await getComps(symbol, peers ?? []);
      return {
        name,
        result: comps?.peers.length ? describeComps(comps) : { error: `Found no similar companies for ${symbol}` },
      };
    }

    case 'compare_stocks': {
      const { symbols } = validatedArgs as ToolArgs<'compare_stocks'>;
      const profiles = await compareStocks(symbols);
      if (profiles.length === 0) {
        return {
          name,
          result: { error: `Could not find any of the specified stocks: ${symbols.join(', ')}` },
        };
      }
      return {
        name,
        result: { symbols: profiles.map(p => p.symbol), profiles: profiles.map(describeStock) },
        display: 'stock-compare',
      };
    }

    case 'get_filings': {
      const { symbol } = validatedArgs as ToolArgs<'get_filings'>;
      const filings = await getRecentFilings(symbol, ['10-K', '10-Q', '8-K', '20-F', '6-K'], 15);
      if (!filings || filings.length === 0) {
        return {
          name,
          result: { error: `No SEC filings found for ${symbol}` },
        };
      }
      return {
        name,
        result: { symbol, filings },
        display: 'filings',
      };
    }

    case 'read_filing': {
      const { symbol, topic, form } = validatedArgs as ToolArgs<'read_filing'>;
      const filing = await readLatestFiling(symbol, topic, form ?? undefined);
      if (!filing) return { name, result: { error: `${symbol} has no ${form ?? 'yearly or quarterly report'} at the SEC` } };
      if (filing.passages.length === 0) return { name, result: { error: `The ${filing.form} filed ${filing.filed} says nothing about "${topic}"` } };
      return { name, result: { symbol, ...filing } };
    }

    case 'get_events': {
      const { symbols } = validatedArgs as ToolArgs<'get_events'>;
      const { earnings, dividends } = await getEventsCalendar(symbols);
      return { name, result: { covers: 'the next 30 days', earnings, dividends } };
    }

    case 'get_market': {
      const { indices, sectors, vix, gainers, losers } = await getMarketOverview();
      return { name, result: { indices, sectors, vix, gainers: gainers.slice(0, 5), losers: losers.slice(0, 5) } };
    }

    default:
      return {
        name,
        result: { error: `Unknown tool: ${name}` },
      };
  }
}
