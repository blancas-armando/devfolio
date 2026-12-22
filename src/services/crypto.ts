/**
 * Cryptocurrency Service
 * Provides crypto market data using CoinGecko
 */

import {
  getTopCoins,
  getCoinDetails,
  searchCoins,
  getCoinPrices,
  symbolToId,
  type CoinMarketData,
  type CoinDetails as CoinDetailsRaw,
} from './providers/coingecko.js';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface CryptoQuote {
  id: string;
  symbol: string;
  name: string;
  price: number;
  // Null for small coins, where CoinGecko is only asked for the price
  change24h: number | null;
  changePercent24h: number | null;
  volume24h: number | null;
  marketCap: number | null;
  rank: number | null;
  high24h: number | null;
  low24h: number | null;
}

export interface CryptoProfile {
  id: string;
  symbol: string;
  name: string;
  description: string;
  price: number;
  // Null where CoinGecko doesn't know, which is common for new and small coins
  rank: number | null;
  changePercent24h: number | null;
  changePercent7d: number | null;
  changePercent30d: number | null;
  changePercent1y: number | null;
  marketCap: number | null;
  volume24h: number | null;
  high24h: number | null;
  low24h: number | null;
  ath: number | null;
  athChangePercent: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  categories: string[];
  website: string | null;
  github: string | null;
  sentiment: { up: number; down: number } | null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Quote Functions
// ═══════════════════════════════════════════════════════════════════════════

function mapCoinToQuote(coin: CoinMarketData): CryptoQuote {
  return {
    id: coin.id,
    symbol: coin.symbol.toUpperCase(),
    name: coin.name,
    price: coin.current_price,
    change24h: coin.price_change_24h,
    changePercent24h: coin.price_change_percentage_24h,
    volume24h: coin.total_volume || null,
    marketCap: coin.market_cap || null,
    rank: coin.market_cap_rank,
    high24h: coin.high_24h,
    low24h: coin.low_24h,
  };
}

type CoinName = Pick<CryptoQuote, 'id' | 'symbol' | 'name' | 'rank'>;
type CoinPrice = Awaited<ReturnType<typeof getCoinPrices>>[string];

function toPriceOnlyQuote(coin: CoinName, price: CoinPrice): CryptoQuote {
  return {
    ...coin,
    price: price.usd,
    changePercent24h: price.usd_24h_change ?? null,
    change24h: null,
    volume24h: null,
    marketCap: null,
    high24h: null,
    low24h: null,
  };
}

const CRYPTO_OUTAGE = "Crypto prices aren't available right now. CoinGecko limits free requests, so try again in a minute.";

/** Null for a coin that doesn't exist, and an error the user can act on for anything else */
function nullIfUnknownCoin(error: unknown): null {
  if (error instanceof Error && error.message.includes('404')) return null;
  throw new Error(CRYPTO_OUTAGE);
}

/**
 * Get top cryptocurrencies
 */
export async function getTopCryptos(limit = 50): Promise<CryptoQuote[]> {
  try {
    const coins = await getTopCoins(limit);
    return coins.map(mapCoinToQuote);
  } catch {
    throw new Error(CRYPTO_OUTAGE);
  }
}

async function findCoin(text: string): Promise<CoinName | null> {
  const symbol = text.toUpperCase();
  const id = symbolToId(symbol);
  if (id) return { id, symbol, name: symbol, rank: null };

  const [match] = (await searchCoins(text)).coins;
  if (!match) return null;
  return { id: match.id, symbol: match.symbol.toUpperCase(), name: match.name, rank: match.market_cap_rank ?? null };
}

/**
 * Get crypto quote by symbol; null when there is no such coin
 */
export async function getCryptoQuote(symbol: string): Promise<CryptoQuote | null> {
  try {
    const coin = await findCoin(symbol);
    if (!coin) return null;

    const topCoin = (await getTopCoins(100)).find(({ id }) => id === coin.id);
    if (topCoin) return mapCoinToQuote(topCoin);

    const { [coin.id]: price } = await getCoinPrices([coin.id]);
    return price ? toPriceOnlyQuote(coin, price) : null;
  } catch (error) {
    return nullIfUnknownCoin(error);
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Profile Functions
// ═══════════════════════════════════════════════════════════════════════════

function mapCoinToProfile(coin: CoinDetailsRaw): CryptoProfile {
  const { current_price, high_24h, low_24h } = coin.market_data;
  return {
    id: coin.id,
    symbol: coin.symbol.toUpperCase(),
    name: coin.name,
    description: coin.description.en?.substring(0, 500) ?? '',
    price: current_price.usd,
    rank: coin.market_cap_rank ?? null,
    changePercent24h: coin.market_data.price_change_percentage_24h ?? null,
    changePercent7d: coin.market_data.price_change_percentage_7d ?? null,
    changePercent30d: coin.market_data.price_change_percentage_30d ?? null,
    changePercent1y: coin.market_data.price_change_percentage_1y ?? null,
    marketCap: coin.market_data.market_cap.usd || null,
    volume24h: coin.market_data.total_volume.usd || null,
    // CoinGecko updates the range later than the price, which can already be outside it
    high24h: high_24h.usd != null ? Math.max(high_24h.usd, current_price.usd) : null,
    low24h: low_24h.usd != null ? Math.min(low_24h.usd, current_price.usd) : null,
    ath: coin.market_data.ath.usd ?? null,
    athChangePercent: coin.market_data.ath_change_percentage.usd ?? null,
    circulatingSupply: coin.market_data.circulating_supply || null,
    totalSupply: coin.market_data.total_supply,
    maxSupply: coin.market_data.max_supply,
    categories: coin.categories ?? [],
    website: coin.links.homepage[0] ?? null,
    github: coin.links.repos_url.github[0] ?? null,
    sentiment: coin.sentiment_votes_up_percentage !== null ? {
      up: coin.sentiment_votes_up_percentage,
      down: coin.sentiment_votes_down_percentage ?? 0,
    } : null,
  };
}

/**
 * Get detailed crypto profile; null when there is no such coin
 */
export async function getCryptoProfile(symbol: string): Promise<CryptoProfile | null> {
  try {
    const coin = await findCoin(symbol);
    const details = coin && await getCoinDetails(coin.id);
    // CoinGecko also lists coins that no longer trade, without a price
    return details?.market_data.current_price.usd ? mapCoinToProfile(details) : null;
  } catch (error) {
    return nullIfUnknownCoin(error);
  }
}
