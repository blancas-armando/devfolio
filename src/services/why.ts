/**
 * Why Service
 * Explains stock movements using AI analysis of news and market data
 */

import { complete } from '../ai/client.js';
import { extractJson } from '../ai/json.js';
import { buildWhyPrompt } from '../ai/promptLibrary.js';
import { AIProviderError } from '../ai/errors.js';
import { formatLargeMoney, formatMoney, formatPercentValue } from '../utils/format.js';
import { getCompanyProfile, getNewsFeed, type NewsArticle } from './market.js';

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

export async function explainMovement(symbol: string): Promise<WhyExplanation | null> {
  const upperSymbol = symbol.toUpperCase();

  // News helps to explain a move, but isn't needed
  const [profile, news] = await Promise.all([getCompanyProfile(upperSymbol), getNewsFeed([upperSymbol]).catch(() => [])]);

  if (!profile) return null;

  // Format news for AI
  const recentNews = news.slice(0, 5);
  const newsContext = recentNews.map((n: NewsArticle) => `- ${n.title} (${n.publisher})`).join('\n');

  // Format stock data for prompt
  const stockData = `- Current price: ${formatMoney(profile.price, profile.currency)}
- Sector: ${profile.sector}
- Market Cap: ${formatLargeMoney(profile.marketCap, profile.currency)}
- YTD Return: ${formatPercentValue(profile.ytdReturn)}`;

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
