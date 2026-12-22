/**
 * Comparison Verdict Service
 * AI-powered stock and ETF comparison recommendations
 */

import { complete } from '../ai/client.js';
import { extractJson } from '../ai/json.js';
import { buildStockComparisonPrompt, buildETFComparisonPrompt } from '../ai/promptLibrary.js';
import { getCompanyProfile, type CompanyProfile } from './market.js';
import { formatLargeMoney, formatMoney, formatPercentValue, formatRatio } from '../utils/format.js';
import { getETFProfile } from './etf.js';
import type { ETFProfile, ETFHolding } from '../types/index.js';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface CategoryWinner {
  category: string;
  winner: string;
  reason: string;
}

export interface ComparisonVerdict {
  winner: string;
  winnerReason: string;
  confidence: 'high' | 'medium' | 'low';
  categoryWinners: CategoryWinner[];
  tradeoffs: string;
  recommendation: string;
  bestFor: Record<string, string>; // e.g., { "growth": "NVDA", "income": "MSFT" }
}

interface VerdictResponse {
  winner: string;
  winnerReason: string;
  confidence: string;
  categoryWinners: Array<{
    category: string;
    winner: string;
    reason: string;
  }>;
  tradeoffs: string;
  recommendation: string;
  bestFor: Record<string, string>;
}

function isVerdictResponse(obj: unknown): obj is VerdictResponse {
  if (typeof obj !== 'object' || obj === null) return false;
  const o = obj as Record<string, unknown>;
  return (
    typeof o.winner === 'string' &&
    typeof o.winnerReason === 'string' &&
    typeof o.confidence === 'string' &&
    Array.isArray(o.categoryWinners) &&
    typeof o.tradeoffs === 'string' &&
    typeof o.recommendation === 'string'
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// Stock Comparison
// ═══════════════════════════════════════════════════════════════════════════

function formatStockForComparison(profile: CompanyProfile): string {
  return `${profile.symbol} (${profile.name}):
- Price: ${formatMoney(profile.price, profile.currency)} (${formatPercentValue(profile.changePercent)})
- Market Cap: ${formatLargeMoney(profile.marketCap, profile.currency)}
- P/E: ${formatRatio(profile.peRatio)}, Forward P/E: ${formatRatio(profile.forwardPE)}
- Revenue Growth (latest quarter vs a year earlier): ${formatPercentValue(profile.revenueGrowth)}
- Profit Margin: ${formatPercentValue(profile.profitMargin, false)}
- Div Yield: ${formatPercentValue(profile.dividendYield, false)}
- YTD Return (without dividends): ${formatPercentValue(profile.ytdReturn)}
- Analyst Target: ${profile.targetPrice !== null ? formatMoney(profile.targetPrice, profile.currency) : 'N/A'} (${profile.recommendationKey ?? 'N/A'})`;
}

export async function getStockComparisonVerdict(symbols: string[]): Promise<ComparisonVerdict | null> {
  if (symbols.length < 2) return null;

  const profiles = await Promise.all(symbols.map(s => getCompanyProfile(s)));
  const validProfiles = profiles.filter((p): p is CompanyProfile => p !== null);

  if (validProfiles.length < 2) return null;

  const stocksData = validProfiles.map(formatStockForComparison).join('\n\n');
  const prompt = buildStockComparisonPrompt(stocksData);

  try {
    const response = await complete(
      {
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 500,
        temperature: 0.3,
      },
      'summary'
    );

    if (!response.content) return null;

    const result = extractJson<VerdictResponse>(response.content, isVerdictResponse);
    if (!result.success || !result.data) return null;

    const validConfidence = ['high', 'medium', 'low'];

    return {
      winner: result.data.winner.toUpperCase(),
      winnerReason: result.data.winnerReason,
      confidence: (validConfidence.includes(result.data.confidence)
        ? result.data.confidence
        : 'medium') as 'high' | 'medium' | 'low',
      categoryWinners: result.data.categoryWinners.map(c => ({
        category: c.category,
        winner: c.winner.toUpperCase(),
        reason: c.reason,
      })),
      tradeoffs: result.data.tradeoffs,
      recommendation: result.data.recommendation,
      bestFor: result.data.bestFor ?? {},
    };
  } catch {
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// ETF Comparison
// ═══════════════════════════════════════════════════════════════════════════

function formatETFForComparison(etf: ETFProfile): string {
  return `${etf.symbol} (${etf.name}):
- Price: ${formatMoney(etf.price, etf.currency)} (${formatPercentValue(etf.changePercent)})
- Expense Ratio: ${etf.expenseRatio !== null ? `${etf.expenseRatio.toFixed(2)}%` : 'N/A'}
- AUM: ${formatLargeMoney(etf.totalAssets, etf.currency)}
- Yield: ${etf.yield !== null ? `${etf.yield.toFixed(2)}%` : 'N/A'}
- 1Y Return: ${formatPercentValue(etf.oneYearReturn)}
- 3Y Return per year: ${formatPercentValue(etf.threeYearReturn)}
- Top Holdings: ${etf.topHoldings.slice(0, 5).map((h: ETFHolding) => `${h.symbol} (${h.weight.toFixed(1)}%)`).join(', ')}`;
}

export async function getETFComparisonVerdict(symbols: string[]): Promise<ComparisonVerdict | null> {
  if (symbols.length < 2) return null;

  const profiles = await Promise.all(symbols.map(s => getETFProfile(s)));
  const validProfiles = profiles.filter((p): p is ETFProfile => p !== null);

  if (validProfiles.length < 2) return null;

  const etfsData = validProfiles.map(formatETFForComparison).join('\n\n');
  const prompt = buildETFComparisonPrompt(etfsData);

  try {
    const response = await complete(
      {
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 500,
        temperature: 0.3,
      },
      'summary'
    );

    if (!response.content) return null;

    const result = extractJson<VerdictResponse>(response.content, isVerdictResponse);
    if (!result.success || !result.data) return null;

    const validConfidence = ['high', 'medium', 'low'];

    return {
      winner: result.data.winner.toUpperCase(),
      winnerReason: result.data.winnerReason,
      confidence: (validConfidence.includes(result.data.confidence)
        ? result.data.confidence
        : 'medium') as 'high' | 'medium' | 'low',
      categoryWinners: result.data.categoryWinners.map(c => ({
        category: c.category,
        winner: c.winner.toUpperCase(),
        reason: c.reason,
      })),
      tradeoffs: result.data.tradeoffs,
      recommendation: result.data.recommendation,
      bestFor: result.data.bestFor ?? {},
    };
  } catch {
    return null;
  }
}
