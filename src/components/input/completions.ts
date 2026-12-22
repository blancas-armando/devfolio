import { splitList } from '../../cli/commands.js';
import { KNOWN_COMMANDS } from '../../utils/fuzzy.js';

export const SCREEN_PRESETS = [
  'gainers', 'losers', 'active', 'trending', 'value', 'growth', 'dividend',
  'tech', 'healthcare', 'finance', 'energy', 'consumer', 'industrial',
];

export const POPULAR_SYMBOLS = [
  'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'NVDA', 'META', 'TSLA',
  'JPM', 'V', 'JNJ', 'WMT', 'PG', 'UNH', 'HD', 'MA',
  'SPY', 'QQQ', 'VTI', 'VOO', 'IWM', 'VGT', 'VUG',
];

const MAX_COMPLETIONS = 10;

const ONE_SYMBOL_COMMANDS = [
  's', 'stock', 'r', 'report', 'research', 'e', 'earnings', 'fin', 'financials', 'why', 'etf', 'hist',
  'options', 'chain', 'filings', 'sec', 'news', 'n',
];
const MANY_SYMBOL_COMMANDS = ['add', 'live', 'cs', 'comps', 'compare'];
const REMOVE_COMMANDS = ['rm', 'remove'];

/** Whole lines that could finish what was typed. What was already typed stays exactly as it is. */
export function getCompletions(input: string, watchlist: string[]): string[] {
  const [, typed, partial] = input.trimStart().match(/^(.*\s)?(\S*)$/s) ?? [];
  const [command, ...earlier] = splitList(typed ?? '');

  // A finished word needs no suggestion, and neither does a symbol that's already in the line
  const finishes = (option: string): boolean =>
    option.length > partial.length && option.toLowerCase().startsWith(partial.toLowerCase());

  if (!command) return partial ? KNOWN_COMMANDS.filter(finishes).slice(0, MAX_COMPLETIONS) : [];

  const used = earlier.map(symbol => symbol.toUpperCase());
  return optionsFor(command.toLowerCase(), used.length, watchlist)
    .filter(option => finishes(option) && !used.includes(option))
    .slice(0, MAX_COMPLETIONS)
    .map(option => typed + option);
}

function optionsFor(command: string, position: number, watchlist: string[]): string[] {
  if (REMOVE_COMMANDS.includes(command)) return watchlist;
  if (MANY_SYMBOL_COMMANDS.includes(command) || (ONE_SYMBOL_COMMANDS.includes(command) && position === 0)) {
    return [...new Set([...watchlist, ...POPULAR_SYMBOLS])];
  }
  if (['screen', 'sc'].includes(command) && position === 0) return SCREEN_PRESETS;
  return [];
}
