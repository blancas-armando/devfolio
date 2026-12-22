/**
 * What a chat answer is based on, in the app's own words.
 * An AI can claim a lookup or a change that never happened, so its text can't be the record.
 */

import type { ToolResult } from '../types/index.js';
import type { AIToolCall } from './providers/types.js';
import type { ToolName } from './tools.js';

/** What each lookup returns; tools that only change something have none */
const LOOKUPS: Partial<Record<ToolName, string>> = {
  show_dashboard: 'your stocks',
  show_portfolio: 'your portfolio',
  lookup_stock: 'figures',
  compare_stocks: 'figures',
  get_comps: 'similar companies',
  lookup_etf: 'fund profile',
  compare_etfs: 'fund profiles',
  get_news: 'news',
  get_filings: 'filing list',
  read_filing: 'filing text',
  get_events: 'dates',
  get_market: 'market',
  get_options: 'options',
  get_crypto: 'coin price',
};

const hasFailed = ({ result }: ToolResult): boolean =>
  typeof result === 'object' && result !== null && 'error' in result;

function describeCall({ name, arguments: args }: AIToolCall): string {
  const symbols = [args.symbol, args.symbols].flat().filter(symbol => typeof symbol === 'string');
  return [symbols.join(', ').toUpperCase(), LOOKUPS[name as ToolName] ?? name.replaceAll('_', ' ')].filter(Boolean).join(' ');
}

/** Results are in the order of their calls. Changes are shown when they are saved, so only their absence is said here */
export function describeActivity(calls: AIToolCall[], results: ToolResult[]): string {
  const lookedUp = calls.filter((call, i) => call.name in LOOKUPS && !hasFailed(results[i]));
  const failed = calls.filter((_, i) => hasFailed(results[i]));
  const list = (items: string[]): string => [...new Set(items)].join('; ') || 'nothing';

  return [
    `Looked up: ${list(lookedUp.map(describeCall))}`,
    ...(failed.length > 0 ? [`Failed: ${list(failed.map(describeCall))}`] : []),
    ...(results.some(({ changed }) => changed) ? [] : ['Changed: nothing']),
  ].join('. ');
}
