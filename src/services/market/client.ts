/**
 * Market Service Client
 *
 * Yahoo Finance client initialization, caching utilities,
 * and API call tracking.
 */

import YahooFinance from 'yahoo-finance2';
import { recordApiCall, recordCacheHit, recordError } from '../stats.js';
import {
  rateLimitedCall,
  getRefreshMultiplier,
  getRateLimitStatus,
  shouldThrottle,
} from '../ratelimit.js';

// ═══════════════════════════════════════════════════════════════════════════
// Yahoo Finance Client
// ═══════════════════════════════════════════════════════════════════════════

/** For an unknown symbol Yahoo sends no options and no reason, and the library then prints its own internals */
async function rejectEmptyOptions(response: Response): Promise<void> {
  const isEmpty = /"result"\s*:\s*\[\s*\]/.test(await response.clone().text());
  if (isEmpty) throw new Error('No data found for this symbol');
}

/**
 * The library prints the request address, session token included, when an answer isn't OK and
 * doesn't say why. Failing first keeps that off the screen.
 */
export const quietFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  if (response.status < 400) {
    if (/\/finance\/options\//.test(String(input))) await rejectEmptyOptions(response);
    return response;
  }

  const givesReason = /"error"\s*:\s*\{/.test(await response.clone().text());
  if (givesReason) return response;
  throw new Error(`Yahoo Finance answered with status ${response.status}`);
};

export const yahooFinance = new YahooFinance({
  fetch: quietFetch,
  suppressNotices: ['yahooSurvey'],
  versionCheck: false,
  // Yahoo often adds fields the library doesn't know yet; its report would fill the user's screen
  validation: { logErrors: false },
});

export const MARKET_OUTAGE = "Market data isn't available right now. Check your connection and try again in a minute.";

/**
 * Handle a failed lookup: null for a symbol that doesn't exist, an error the user can act on for
 * anything else, so an outage never looks like a wrong symbol
 */
export function nullIfUnknownSymbol(error: unknown): null {
  if (error instanceof Error && /not found|no data found|no fundamentals data/i.test(error.message)) return null;
  throw new Error(MARKET_OUTAGE);
}

// ═══════════════════════════════════════════════════════════════════════════
// In-Memory Cache
// ═══════════════════════════════════════════════════════════════════════════

const cache = new Map<string, { data: unknown; expires: number }>();

export function getCached<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expires) {
    cache.delete(key);
    return null;
  }
  recordCacheHit(key);
  return entry.data as T;
}

export function setCache(key: string, data: unknown, ttlMs: number): void {
  cache.set(key, { data, expires: Date.now() + ttlMs });
}

export function clearCache(): void {
  cache.clear();
}

// ═══════════════════════════════════════════════════════════════════════════
// API Call Tracking
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Wrapper to track API calls with rate limiting
 */
export async function trackedApiCall<T>(
  endpoint: string,
  fn: () => Promise<T>,
  options: { essential?: boolean; dedupeKey?: string } = {}
): Promise<T> {
  const start = Date.now();
  try {
    const result = await rateLimitedCall(
      endpoint,
      async () => {
        const data = await fn();
        recordApiCall(endpoint, false, Date.now() - start);
        return data;
      },
      options
    );
    return result;
  } catch (error) {
    recordError(error instanceof Error ? error.message : 'Unknown error');
    throw error;
  }
}

// Re-export rate limit utilities for use by other modules
export { getRefreshMultiplier, getRateLimitStatus, shouldThrottle };
