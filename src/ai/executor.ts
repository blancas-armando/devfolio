import type { ToolName } from './tools.js';
import type { ToolResult } from '../types/index.js';
import { getWatchlist, addToWatchlist, removeFromWatchlist } from '../db/watchlist.js';
import { addHolding } from '../db/portfolio.js';
import { describePortfolio } from './describePortfolio.js';
import { getCompanyProfile, getQuote, getNewsFeed, compareStocks } from '../services/market.js';
import { getOptionsOverview } from '../services/options.js';
import { getCryptoQuote } from '../services/crypto.js';
import { getETFProfile, compareETFs } from '../services/etf.js';
import { getRecentFilings } from '../services/sec.js';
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

/** Run a tool; a failure becomes an error the AI can explain instead of ending the chat */
export async function executeTool(
  name: ToolName,
  args: Record<string, unknown>
): Promise<ToolResult> {
  try {
    return await runTool(name, args);
  } catch (error) {
    return { name, result: { error: error instanceof Error ? error.message : 'The lookup failed' } };
  }
}

async function runTool(
  name: ToolName,
  args: Record<string, unknown>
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
      const added = addToWatchlist(symbols);
      return {
        name,
        result: { added, watchlist: getWatchlist() },
        display: 'watchlist',
      };
    }

    case 'remove_from_watchlist': {
      const { symbols } = validatedArgs as ToolArgs<'remove_from_watchlist'>;
      const removed = removeFromWatchlist(symbols);
      return {
        name,
        result: { removed, watchlist: getWatchlist() },
        display: 'watchlist',
      };
    }

    case 'lookup_stock': {
      const { symbol } = validatedArgs as ToolArgs<'lookup_stock'>;
      const stock = await getCompanyProfile(symbol) ?? await getQuote(symbol);
      return {
        name,
        result: stock ? compact(stock, NOT_FOR_AI) : { error: `Could not find a price for ${symbol}` },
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
      const holding = addHolding(symbol, shares, cost_basis);
      const portfolio = await describePortfolio();
      return {
        name,
        result: { holding, portfolio },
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
        result: { symbols: profiles.map(p => p.symbol), profiles: profiles.map(p => compact(p, NOT_FOR_AI)) },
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

    default:
      return {
        name,
        result: { error: `Unknown tool: ${name}` },
      };
  }
}
