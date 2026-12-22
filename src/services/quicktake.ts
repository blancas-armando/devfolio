/**
 * AI Quick Take Generator
 * Generates brief AI-powered stock assessments
 */

import { complete, isAIAvailable } from '../ai/client.js';
import { usesOnlyChatGPT } from '../ai/config.js';
import { explainMissingAnswer, SHORT_ANSWER_TIMEOUT_MS } from '../ai/errors.js';
import { extractJson } from '../ai/json.js';
import { buildQuickTakePrompt } from '../ai/promptLibrary.js';
import { formatLargeMoney, formatMoney, formatPercentValue } from '../utils/format.js';
import type { CompanyProfile } from './market.js';

export interface QuickTake {
  sentiment: 'bullish' | 'bearish' | 'neutral';
  summary: string;
  keyPoint: string;
}

export type QuickTakeResult = {
  quickTake: QuickTake | null;
  /** Why there is no quick take, when one was expected */
  aiError?: string;
};

function formatProfileForAI(profile: CompanyProfile): string {
  const lines: string[] = [
    `${profile.symbol} - ${profile.name}`,
    `Sector: ${profile.sector}, Industry: ${profile.industry}`,
    `Price: ${formatMoney(profile.price, profile.currency)} (${formatPercentValue(profile.changePercent)} in the latest session)`,
  ];

  if (profile.marketCap) {
    lines.push(`Market Cap: ${formatLargeMoney(profile.marketCap, profile.currency)}`);
  }
  if (profile.peRatio) {
    lines.push(`P/E: ${profile.peRatio.toFixed(1)}, Forward P/E: ${profile.forwardPE?.toFixed(1) ?? 'N/A'}`);
  }
  if (profile.revenueGrowth !== null) {
    lines.push(`Revenue Growth (latest quarter vs a year earlier): ${profile.revenueGrowth.toFixed(1)}%`);
  }
  if (profile.profitMargin !== null) {
    lines.push(`Profit Margin: ${profile.profitMargin.toFixed(1)}%`);
  }
  if (profile.ytdReturn !== null) {
    lines.push(`YTD Return: ${profile.ytdReturn >= 0 ? '+' : ''}${profile.ytdReturn.toFixed(1)}%`);
  }
  if (profile.targetPrice) {
    const upside = ((profile.targetPrice - profile.price) / profile.price) * 100;
    lines.push(
      `Analyst Target: ${formatMoney(profile.targetPrice, profile.currency)} (${upside >= 0 ? '+' : ''}${upside.toFixed(1)}% upside)`
    );
  }
  if (profile.recommendationKey) {
    lines.push(`Analyst Rating: ${profile.recommendationKey.toUpperCase()}`);
  }
  if (profile.debtToEquity !== null) {
    lines.push(`Debt/Equity: ${profile.debtToEquity.toFixed(2)}`);
  }

  return lines.join('\n');
}

function isQuickTakeResponse(obj: unknown): obj is QuickTake {
  if (typeof obj !== 'object' || obj === null) return false;
  const o = obj as Record<string, unknown>;
  return (
    (o.sentiment === 'bullish' || o.sentiment === 'bearish' || o.sentiment === 'neutral') &&
    typeof o.summary === 'string' &&
    typeof o.keyPoint === 'string'
  );
}

export async function getQuickTake(profile: CompanyProfile): Promise<QuickTakeResult> {
  // Someone whose ChatGPT sign-in ended should hear about it, so ask anyway and show the error
  if (!isAIAvailable() && !usesOnlyChatGPT()) return { quickTake: null };

  try {
    const data = formatProfileForAI(profile);
    const prompt = buildQuickTakePrompt(data);

    const response = await complete(
      {
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 150,
        temperature: 0.3,
        signal: AbortSignal.timeout(SHORT_ANSWER_TIMEOUT_MS),
      },
      'quick'
    );

    const result = extractJson<QuickTake>(response.content ?? '', isQuickTakeResponse);
    if (!result.success || !result.data) throw new Error("The answer isn't in the format asked for");

    const { sentiment, summary, keyPoint } = result.data;
    return { quickTake: { sentiment, summary, keyPoint } };
  } catch (error) {
    return {
      quickTake: null,
      aiError: explainMissingAnswer(error),
    };
  }
}
