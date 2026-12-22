/**
 * Why Service
 * Explains stock movements using AI analysis of news and market data
 */

import { complete } from '../ai/client.js';
import { extractJson } from '../ai/json.js';
import { buildWhyPrompt } from '../ai/promptLibrary.js';
import { AIProviderError } from '../ai/errors.js';
import { formatLargeMoney, formatMoney, formatPercentValue } from '../utils/format.js';
import { getCompanyProfile, getNewsFeed, getQuotes } from './market.js';

export interface WhyExplanation {
  symbol: string;
  price: number;
  /** Currency of the price; GBp means pence */
  currency: string;
  changePercent: number;
  headline: string;
  explanation: string;
  factors: string[];
  newsContext: string[];
}

interface WhyResponse {
  headline: string;
  explanation: string;
  factors: string[];
  newsContext: string[];
}

function isWhyResponse(obj: unknown): obj is WhyResponse {
  if (typeof obj !== 'object' || obj === null) return false;
  const o = obj as Record<string, unknown>;
  return (
    typeof o.headline === 'string' &&
    typeof o.explanation === 'string' &&
    Array.isArray(o.factors) &&
    Array.isArray(o.newsContext)
  );
}

/** Funds that follow each sector, by the names Yahoo gives sectors */
const SECTOR_FUNDS: Record<string, string> = {
  'Technology': 'XLK',
  'Healthcare': 'XLV',
  'Financial Services': 'XLF',
  'Energy': 'XLE',
  'Consumer Cyclical': 'XLY',
  'Consumer Defensive': 'XLP',
  'Industrials': 'XLI',
  'Basic Materials': 'XLB',
  'Real Estate': 'XLRE',
  'Utilities': 'XLU',
  'Communication Services': 'XLC',
};

/** How the S&P 500 and the sector moved, so a market-wide move isn't blamed on the company */
async function describeMarket(sector: string): Promise<string> {
  const names: Record<string, string> = { '^GSPC': 'S&P 500 today' };
  if (sector in SECTOR_FUNDS) names[SECTOR_FUNDS[sector]] = `${sector} sector today`;

  const quotes = await getQuotes(Object.keys(names)).catch(() => []);
  // A saved price from an outage says nothing about today
  return quotes.filter(quote => !quote.isStale).map(({ symbol, changePercent }) => `\n- ${names[symbol]}: ${formatPercentValue(changePercent)}`).join('');
}

export async function explainMovement(symbol: string): Promise<WhyExplanation | null> {
  const upperSymbol = symbol.toUpperCase();

  // News helps to explain a move, but isn't needed
  const [profile, news] = await Promise.all([getCompanyProfile(upperSymbol), getNewsFeed([upperSymbol]).catch(() => [])]);

  if (!profile) return null;

  // Format news for AI
  const newsContext = news
    .slice(0, 10)
    .map(({ title, publisher, publishedAt }) => `- ${publishedAt.toISOString().slice(0, 10)}: ${title} (${publisher})`)
    .join('\n');

  // Format stock data for prompt
  const stockData = `- Current price: ${formatMoney(profile.price, profile.currency)}
- Sector: ${profile.sector}
- Market Cap: ${formatLargeMoney(profile.marketCap, profile.currency)}
- YTD Return: ${formatPercentValue(profile.ytdReturn)}${await describeMarket(profile.sector)}`;

  const prompt = buildWhyPrompt(
    profile.symbol,
    profile.name,
    profile.changePercent,
    stockData,
    newsContext
  );

  const response = await complete(
    {
      messages: [{ role: 'user', content: prompt }],
      maxTokens: 400,
      temperature: 0.3,
    },
    'quick'
  );

  const result = extractJson<WhyResponse>(response.content ?? '', isWhyResponse);
  if (!result.success || !result.data) throw new AIProviderError("The AI's answer couldn't be read. Try again.");

  return {
    symbol: upperSymbol,
    price: profile.price,
    currency: profile.currency,
    changePercent: profile.changePercent,
    headline: result.data.headline,
    explanation: result.data.explanation,
    factors: result.data.factors,
    newsContext: result.data.newsContext,
  };
}
