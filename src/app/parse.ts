/**
 * Works out what a typed line means, without doing anything yet
 */

import { isSymbol, parseFinancialsCommand, parseHistoryCommand, splitList, toSymbol } from '../cli/commands.js';
import type { PulseConfig } from '../db/config.js';
import { KNOWN_COMMANDS } from '../utils/fuzzy.js';

/** What to tell the user when a line can't be run as typed */
export type Problem = { problem: string };

const ADD_HOLDING_EXAMPLE = 'add 5 shares of MSFT at $420';

// ═══════════════════════════════════════════════════════════════════════════
// Commands or plain language
// ═══════════════════════════════════════════════════════════════════════════

/** Words that turn "news about Tesla" into a sentence. None is a well-known ticker. */
const SENTENCE_WORDS = new Set([
  'about', 'the', 'of', 'to', 'with', 'from', 'in', 'is', 'my', 'for', 'me', 'i', 'am', 'was', 'were', 'has', 'should',
]);

/** What follows these is free text, so it may look like a sentence */
const TAKES_FREE_TEXT = new RegExp(
  '^(?:' + [
    String.raw`(?:filings|sec)\s+\S+\s+(?:search|risks|cache|stats)`,
    String.raw`recall\s+search`,
    String.raw`alerts?\s+webhook`,
    String.raw`groups?\s+(?:save|load|rm|delete)`,
    String.raw`pulse\s+(?:set|config)`,
    String.raw`export\s+(?:history|hist)`,
    String.raw`(?:preferences|prefs)\s+reset`,
  ].join('|') + String.raw`)\b`,
  'i'
);

/** Commands that take one word at most, so more words make a sentence */
const TAKES_ONE_WORD = new Set([
  'brief', 'pulse', 'news', 'read', 'research', 'report', 'earnings', 'why', 'watchlist', 'portfolio', 'etf', 'filing',
  'screen', 'crypto', 'stats', 'recall', 'tutorial', 'help', 'home', 'clear', 'setup', 'config', 'quit', 'exit',
]);

const isPlainArgument = (word: string): boolean =>
  isSymbol(word) || /^[\d.,/$%-]+$/.test(word);

/** Whether a line only happens to start with a command word, like "news about Tesla" */
export function isSentence(input: string): boolean {
  const [first, ...rest] = input.trim().split(/\s+/);
  const command = first.toLowerCase();
  const words = splitList(rest.join(' '));

  if (!KNOWN_COMMANDS.includes(command) || TAKES_FREE_TEXT.test(input.trim()) || words.length < 2) return false;
  // "fin AAPL is" asks for the income statement
  if (parseFinancialsCommand(input.trim()) || parseHistoryCommand(input.trim())) return false;
  if (input.trim().endsWith('?') || words.some(word => SENTENCE_WORDS.has(word))) return true;
  // Someone who types only capitals means symbols: "add AAPL GOOGLE" is a misspelled command
  if (words.every(word => word === word.toUpperCase())) return false;
  return TAKES_ONE_WORD.has(command) || !words.every(isPlainArgument);
}

/** "alert NVDA below 120" asks for something the app can't do */
export function isPriceAlert(input: string): boolean {
  return /^alerts?\s+(?!(?:webhooks?|list|help)\b)\S/i.test(input.trim());
}

/** Commands that need no AI and fit a question about these symbols */
export function freeCommandsFor([symbol, ...others]: string[]): string[] {
  if (!symbol) return ['brief', 'pulse', 'news', 's AAPL'];
  const comparison = others.length > 0 ? [`cs ${[symbol, ...others].slice(0, 4).join(' ')}`] : [];
  return [...comparison, `s ${symbol}`, `news ${symbol}`, 'brief'];
}

/** AI keys and sign-in tokens, which must never be shown, saved or sent */
export function containsApiKey(input: string): boolean {
  return /(?:^|[^\w-])(?:sk-|gsk_|xai-|AIza|eyJ)[\w-]{16,}/.test(input);
}

// ═══════════════════════════════════════════════════════════════════════════
// Watchlist and holdings
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Turn "add NVDA to my watchlist" into "add NVDA". Names stay as they are, for the AI:
 * Apple and Ford look like symbols but aren't the right ones.
 */
export function withoutWatchlistPhrase(input: string, isKnownSymbol: (symbol: string) => boolean): string {
  const match = input.match(/^(add|rm|remove)\s+(.+?)\s+(?:to|from)\s+(?:my\s+|the\s+)?watchlist[.!]?$/i);
  if (!match) return input;

  const isTicker = (word: string): boolean => isSymbol(word) && (word === word.toUpperCase() || isKnownSymbol(toSymbol(word)));
  return splitList(match[2]).every(isTicker) ? `${match[1]} ${match[2]}` : input;
}

/** "$1,234.50" as a number, or null when it isn't a number above zero */
function parseAmount(text: string): number | null {
  if (!/^\$?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.\d*)?$/.test(text)) return null;
  const amount = Number(text.replace(/[$,]/g, ''));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export type NewHolding = { symbol: string; shares: number; price: number };

/** One or more purchases, like "add 5 shares of MSFT at $420, 10 AAPL at 150"; null when the line is something else */
export function parseNewHoldings(input: string): NewHolding[] | Problem | null {
  const start = input.trim().match(/^(?:i\s+)?(?:add|bought)\s+(.+?)[.!]?$/i);
  if (!start) return null;

  const holdings: NewHolding[] = [];
  for (const purchase of start[1].split(/(?:,\s+|\s+and\s+)(?=[-+$]?[\d.])/i)) {
    const holding = parseNewHolding(purchase);
    if (!holding || 'problem' in holding) return holding;
    holdings.push(holding);
  }
  return holdings;
}

/** "5 shares of MSFT at $420" */
function parseNewHolding(purchase: string): NewHolding | Problem | null {
  const start = purchase.match(/^([-+$]?[\d.,]+)\s+(.+)$/);
  if (!start) return null;

  const [, shares, rest] = start;
  const [symbol, price, extra] = rest
    .replace(/^shares?\s+(?:of\s+)?/i, '')
    .replace(/\s+to\s+(?:my\s+|the\s+)?portfolio\b/i, '')
    .replace(/\s+(?:each|(?:per|a)\s+share)$/i, '')
    .replace(/\s+(?:at\s+|@\s*)/i, ' ')
    .split(/\s+/);
  if (!isSymbol(symbol) || extra) return null;

  if (!price) return { problem: `Add the price you paid for each share, like: ${ADD_HOLDING_EXAMPLE}` };

  const amounts = { shares: parseAmount(shares), price: parseAmount(price) };
  if (amounts.shares === null || amounts.price === null) {
    return { problem: `Shares and price must be numbers above zero, like: ${ADD_HOLDING_EXAMPLE}` };
  }
  return { symbol: toSymbol(symbol), shares: amounts.shares, price: amounts.price };
}

export type Sale = { symbol: string; shares: number; hasPrice: boolean };

/** "sold 5 AAPL", with or without its price, or "rm 5 AAPL"; null when the line is something else */
export function parseSale(input: string): Sale | Problem | null {
  const line = input.trim().replace(/[.!]$/, '').replace(/\s+from\s+(?:my\s+|the\s+)?portfolio$/i, '');
  const match = line.match(/^(?:i\s+)?(sold|sell|rm|remove)\s+(?:([-+$]?[\d.,]+)\s+)?(?:shares?\s+(?:of\s+)?)?(\S+)(\s+(?:at|for|@)\s*\$?[\d.,]+(?:\s+(?:each|(?:per|a)\s+share))?)?$/i);
  if (!match || !isSymbol(match[3])) return null;

  const [, verb, amount, word, price] = match;
  const symbol = toSymbol(word);
  if (!amount) {
    return /^s/i.test(verb) ? { problem: `Say how many shares, like: sold 5 ${symbol}. If you sold all of them: rm ${symbol} from portfolio` } : null;
  }

  const shares = parseAmount(amount);
  return shares === null ? { problem: `Shares must be a number above zero, like: sold 5 ${symbol}` } : { symbol, shares, hasPrice: Boolean(price) };
}

/** The symbols in "rm MSFT from my portfolio"; null when the line is something else */
export function parseHoldingRemoval(input: string): string[] | null {
  const match = input.trim().match(/^(?:rm|remove)\s+(.+?)\s+from\s+(?:my\s+|the\s+)?portfolio[.!]?$/i);
  if (!match) return null;

  const words = splitList(match[1]);
  return words.every(word => isSymbol(word) && !SENTENCE_WORDS.has(word)) ? words.map(toSymbol) : null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Settings and numbers
// ═══════════════════════════════════════════════════════════════════════════

type PulseSetting = { field: keyof PulseConfig; meaning: string };

const PULSE_SETTINGS: Record<string, PulseSetting> = {
  drop: { field: 'indexDropThreshold', meaning: 'alert when an index falls this %' },
  rise: { field: 'indexRiseThreshold', meaning: 'alert when an index rises this %' },
  vix: { field: 'vixThreshold', meaning: 'alert when the VIX is above this' },
  mover: { field: 'moverThreshold', meaning: 'show stocks that move more than this %' },
};

const MAX_PULSE_VALUE = 100;

export const PULSE_HELP = [
  'Change one with: pulse set <name> <number>',
  ...Object.entries(PULSE_SETTINGS).map(([name, { meaning }]) => `${name.padEnd(6)} ${meaning}`),
];

export function parsePulseSetting(name: string, value = ''): { updates: Partial<PulseConfig> } | Problem {
  if (!Object.hasOwn(PULSE_SETTINGS, name)) return { problem: `There is no pulse setting called "${name}"` };

  const amount = parseAmount(value.replace(/%$/, ''));
  if (amount === null || amount > MAX_PULSE_VALUE) {
    return { problem: `${name} must be a number above 0 and up to ${MAX_PULSE_VALUE}, like: pulse set ${name} 5` };
  }
  return { updates: { [PULSE_SETTINGS[name].field]: amount } };
}

const MAX_COUNT = 1000;

export const COUNT_HELP = `Use a whole number from 1 to ${MAX_COUNT}`;

/** How many commands to list, or null when it isn't a usable number */
export function parseCount(text: string | undefined, fallback: number): number | null {
  if (text === undefined) return fallback;
  const count = Number(text);
  return Number.isInteger(count) && count >= 1 && count <= MAX_COUNT ? count : null;
}
