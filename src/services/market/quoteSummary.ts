import type { QuoteSummaryModules, QuoteSummaryResult } from 'yahoo-finance2/modules/quoteSummary';
import { yahooFinance } from './client.js';

/**
 * What Yahoo knows about a symbol. The library's own check stays off: it throws away the whole
 * answer over one field it doesn't expect, such as a new word in an old analyst rating.
 * Every field can be missing, so callers have to handle that.
 */
export async function getQuoteSummary(symbol: string, modules: QuoteSummaryModules[]): Promise<QuoteSummaryResult> {
  return await yahooFinance.quoteSummary(symbol, { modules }, { validateResult: false }) as QuoteSummaryResult;
}
