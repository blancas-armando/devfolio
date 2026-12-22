/**
 * CLI Command Handlers
 * Functions that fetch data and call display functions
 */

import chalk from 'chalk';
import { getCompanyProfile, compareStocks, getMarketOverview, getNewsFeed, fetchArticleContent } from '../services/market.js';
import { getMarketBrief } from '../services/brief.js';
import { generateResearchReport } from '../services/research.js';
import { generateEarningsReport } from '../services/earnings.js';
import { getETFProfile, compareETFs } from '../services/etf.js';
import { getRecentFilings } from '../services/sec.js';
import { getQuickTake } from '../services/quicktake.js';
import { explainMovement } from '../services/why.js';
import { getMarketPulse } from '../services/pulse.js';
import { runScreener, getAvailablePresets, getRelatedStocks, type ScreenerPreset } from '../services/screener.js';
import { getFinancialStatements } from '../services/financials.js';
import { addToWatchlist, removeFromWatchlist } from '../db/watchlist.js';
import { getPulseConfig, updatePulseConfig, type PulseConfig } from '../db/config.js';
import { ErrorMessages } from '../utils/errors.js';
import {
  displayCompanyProfile,
  displayStockComparison,
  displayMarketOverview,
  displayMarketBrief,
  displayETFProfile,
  displayETFComparison,
  displayEarningsReport,
  displayResearchReport,
  displayNewsFeed,
  displayArticle,
  displayFilings,
  displayFiling,
  displayWhyExplanation,
  displayMarketPulse,
  displayPulseConfig,
  displayScreenerResults,
  displayScreenerPresets,
  displayFinancialStatements,
  showWatchlist,
  showPortfolio,
  showHomeScreen,
  showHelp,
} from './display/index.js';
import { displayActionableError } from './ui.js';
import { getLastNewsArticles, getLastFilings, getLastFilingsSymbol } from './state.js';

// ═══════════════════════════════════════════════════════════════════════════
// Command Parsers
// ═══════════════════════════════════════════════════════════════════════════

/** AAPL, BRK.B, 0700.HK, NOVO-B.CO, BTC-USD or ^GSPC: always with a letter, so a plain number is not one */
const SYMBOL = String.raw`(?=\S*[a-z])(?:\^[a-z0-9]{1,9}|[a-z0-9&-]{1,12}[.=][a-z]{1,4}|[a-z0-9]{1,5}(?:-[a-z]{1,4})?)`;

const SYMBOL_ONLY = new RegExp(`^${SYMBOL}$`, 'i');

export function isSymbol(input: string): boolean {
  return SYMBOL_ONLY.test(input);
}

/** Yahoo writes share classes with a dash: BRK.B is BRK-B */
export function toSymbol(input: string): string {
  return input.toUpperCase().replace(/\.([ABC])$/, '-$1');
}

/** The words of a list such as "AAPL msft, GOOGL and NVDA" */
export function splitList(input: string): string[] {
  return input.split(/[\s,]+/).filter(word => word && !['and', 'vs', '&'].includes(word));
}

/** Match a command word followed by a symbol and, if given, a pattern for what may come after it */
function matchSymbolCommand(input: string, words: string, after = ''): RegExpMatchArray | null {
  return input.match(new RegExp(`^(?:${words})\\s+(${SYMBOL})${after}$`, 'i'));
}

function parseSymbolCommand(input: string, words: string): string | null {
  const match = matchSymbolCommand(input, words);
  return match && toSymbol(match[1]);
}

export function parseStockCommand(input: string): { symbol: string; timeframe?: string } | null {
  // Match: s AAPL, s AAPL 1y, stock MSFT 3m, s AAPL max
  const match = matchSymbolCommand(input, 's|stock', String.raw`(?:\s+(1d|5d|1m|3m|6m|1y|5y|10y|max|all))?`);
  return match && { symbol: toSymbol(match[1]), timeframe: match[2]?.toLowerCase() };
}

export function parseReportCommand(input: string): string | null {
  return parseSymbolCommand(input, 'r|report|primer|research');
}

export function parseEarningsCommand(input: string): string | null {
  return parseSymbolCommand(input, 'e|earnings');
}

export function parseETFCommand(input: string): string | null {
  return parseSymbolCommand(input, 'etf|fund');
}

export function parseWhyCommand(input: string): string | null {
  return parseSymbolCommand(input, 'why');
}

/** Two or more symbols, without repeats. The caller decides how many are too many. */
function parseComparison(input: string, words: string): string[] | null {
  const match = input.match(new RegExp(`^(?:${words})\\s+(.+)$`, 'i'));
  const symbols = match ? splitList(match[1]) : [];
  return symbols.length >= 2 && symbols.every(isSymbol) ? [...new Set(symbols.map(toSymbol))] : null;
}

export function parseCompareCommand(input: string): string[] | null {
  return parseComparison(input, 'compare|cmp|vs');
}

export function parseStockCompareCommand(input: string): string[] | null {
  return parseComparison(input, 'cs');
}

/** The company first, then any peers the user named */
export function parseCompsCommand(input: string): string[] | null {
  const match = input.match(/^comps\s+(.+)$/i);
  const symbols = match ? splitList(match[1]) : [];
  return symbols.length > 0 && symbols.every(isSymbol) ? [...new Set(symbols.map(toSymbol))] : null;
}

export interface FinancialsCommandResult {
  symbol: string;
  type?: 'income' | 'balance' | 'cashflow';
  period: 'annual' | 'quarterly';
}

export function parseFinancialsCommand(input: string): FinancialsCommandResult | null {
  // Match: fin AAPL, fin AAPL income, fin AAPL q, fin AAPL income q
  const match = matchSymbolCommand(
    input,
    'fin|financials|statements',
    String.raw`(?:\s+(income|balance|cashflow|cf|is|bs|q|quarterly))?(?:\s+(q|quarterly))?`
  );
  if (match) {
    const symbol = toSymbol(match[1]);
    let type: 'income' | 'balance' | 'cashflow' | undefined;
    let period: 'annual' | 'quarterly' = 'annual';

    // Check both capture groups for type and period
    const args = [match[2], match[3]].filter(Boolean).map(s => s.toLowerCase());

    for (const arg of args) {
      if (arg === 'income' || arg === 'is') type = 'income';
      else if (arg === 'balance' || arg === 'bs') type = 'balance';
      else if (arg === 'cashflow' || arg === 'cf') type = 'cashflow';
      else if (arg === 'q' || arg === 'quarterly') period = 'quarterly';
    }

    return { symbol, type, period };
  }
  return null;
}

export interface HistoryCommandResult {
  symbol: string;
  period: 'annual' | 'quarterly';
}

export function parseHistoryCommand(input: string): HistoryCommandResult | null {
  // Match: history AAPL, hist AAPL, hist AAPL q, hist AAPL quarterly
  const match = matchSymbolCommand(input, 'history|hist', String.raw`(?:\s+(q|quarterly))?`);
  if (match) {
    return {
      symbol: toSymbol(match[1]),
      period: match[2] ? 'quarterly' : 'annual',
    };
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Command Handlers
// ═══════════════════════════════════════════════════════════════════════════

export async function showStock(symbol: string, timeframe?: string): Promise<void> {
  const upperSymbol = symbol.toUpperCase();

  // Fetch profile with timeframe for historical data
  const profile = await getCompanyProfile(upperSymbol, timeframe);

  if (!profile) {
    displayActionableError({
      message: ErrorMessages.symbolNotFound(upperSymbol),
      suggestions: [
        'Check the ticker symbol for typos',
        'Some tickers use periods (e.g., BRK.B)',
        'The stock may be delisted or too new',
      ],
      tryCommands: [
        'screen gainers',
        'screen tech',
      ],
    });
    return;
  }

  // Fetch AI quick take and related stocks in parallel
  const [{ quickTake }, relatedStocks] = await Promise.all([
    getQuickTake(profile),
    getRelatedStocks(upperSymbol),
  ]);

  displayCompanyProfile(profile, quickTake, relatedStocks, timeframe);
}

export async function showStockComparison(symbols: string[]): Promise<void> {
  const profiles = await compareStocks(symbols.map(s => s.toUpperCase()));

  if (profiles.length === 0) {
    displayActionableError({
      message: 'Could not find any of the specified stocks',
      suggestions: [
        'Check the ticker symbols for typos',
        'Make sure to use valid stock symbols',
      ],
      tryCommands: [
        'cs AAPL MSFT GOOGL',
        'compare SPY QQQ',
      ],
    });
    return;
  }

  if (profiles.length === 1) {
    displayCompanyProfile(profiles[0]);
    return;
  }

  displayStockComparison(profiles);
}

export async function showMarket(): Promise<void> {
  const overview = await getMarketOverview();
  displayMarketOverview(overview);
}

export async function showBrief(): Promise<void> {
  const brief = await getMarketBrief();
  displayMarketBrief(brief);
}

export async function showNews(symbols?: string[]): Promise<void> {
  const articles = await getNewsFeed(symbols);
  displayNewsFeed(articles, symbols);
}

export async function showReport(symbol: string): Promise<void> {
  const report = await generateResearchReport(symbol.toUpperCase());

  if (!report) {
    console.log('');
    console.log(chalk.red(`  ${ErrorMessages.researchUnavailable(symbol.toUpperCase())}`));
    console.log(chalk.dim('    Check the symbol is valid and try again.'));
    console.log('');
    return;
  }

  displayResearchReport(report);
}

export async function showEarnings(symbol: string): Promise<void> {
  const report = await generateEarningsReport(symbol.toUpperCase());

  if (!report) {
    console.log('');
    console.log(chalk.red(`  ${ErrorMessages.earningsUnavailable(symbol.toUpperCase())}`));
    console.log(chalk.dim('    This company may not have recent earnings data.'));
    console.log('');
    return;
  }

  displayEarningsReport(report);
}

export async function showETF(symbol: string): Promise<void> {
  const etf = await getETFProfile(symbol.toUpperCase());

  if (!etf) {
    displayActionableError({
      message: `Could not find ETF "${symbol.toUpperCase()}"`,
      suggestions: [
        'Check the ticker symbol for typos',
        'Make sure this is an ETF, not a stock',
      ],
      tryCommands: [
        'etf SPY',
        'etf QQQ',
        'etf VTI',
      ],
    });
    return;
  }

  displayETFProfile(etf);
}

export async function showETFComparison(symbols: string[]): Promise<void> {
  const etfs = await compareETFs(symbols.map(s => s.toUpperCase()));

  if (etfs.length === 0) {
    displayActionableError({
      message: 'Could not find any of the specified ETFs',
      suggestions: [
        'Check the ticker symbols for typos',
        'Make sure these are ETFs, not stocks',
      ],
      tryCommands: [
        'compare VTI SPY',
        'compare QQQ IWM',
      ],
    });
    return;
  }

  if (etfs.length === 1) {
    displayETFProfile(etfs[0]);
    return;
  }

  displayETFComparison(etfs);
}

export async function showFilings(symbol: string): Promise<void> {
  const filings = await getRecentFilings(symbol.toUpperCase(), undefined, 15);

  if (filings.length === 0) {
    console.log('');
    console.log(chalk.yellow(`  No SEC filings found for ${symbol.toUpperCase()}`));
    console.log(chalk.dim('  This symbol may not be a US-listed company.'));
    console.log('');
    return;
  }

  displayFilings(filings, symbol);
}

export async function showFilingContent(filingNum: number): Promise<void> {
  const lastFilings = getLastFilings();
  const lastFilingsSymbol = getLastFilingsSymbol();

  if (lastFilings.length === 0) {
    console.log('');
    console.log(chalk.yellow('  No filings loaded. Run "filings <symbol>" first.'));
    console.log('');
    return;
  }

  if (filingNum < 1 || filingNum > lastFilings.length) {
    console.log('');
    console.log(chalk.red(`  Invalid filing number. Use 1-${lastFilings.length}`));
    console.log('');
    return;
  }

  const filing = lastFilings[filingNum - 1];
  await displayFiling(filing, lastFilingsSymbol);
}

export async function showWhy(symbol: string): Promise<void> {
  const explanation = await explainMovement(symbol.toUpperCase());

  if (!explanation) {
    console.log('');
    console.log(chalk.red(`  Could not analyze movement for ${symbol.toUpperCase()}.`));
    console.log(chalk.dim('    The stock may not have significant recent activity.'));
    console.log('');
    return;
  }

  displayWhyExplanation(explanation);
}

export async function showFinancials(
  symbol: string,
  statementType?: 'income' | 'balance' | 'cashflow'
): Promise<void> {
  const statements = await getFinancialStatements(symbol.toUpperCase());

  if (!statements) {
    displayActionableError({
      message: `Could not fetch financial statements for "${symbol.toUpperCase()}"`,
      suggestions: [
        'Check the ticker symbol for typos',
        'This may be a non-US stock or the data may be unavailable',
      ],
      tryCommands: [
        `s ${symbol.toUpperCase()}`,
        'fin AAPL',
      ],
    });
    return;
  }

  displayFinancialStatements(statements, statementType ?? 'all');
}

export async function readArticle(articleNum: number): Promise<void> {
  const lastNewsArticles = getLastNewsArticles();

  if (lastNewsArticles.length === 0) {
    console.log('');
    console.log(chalk.yellow('  No articles loaded. Run "news" first to see articles.'));
    console.log('');
    return;
  }

  if (articleNum < 1 || articleNum > lastNewsArticles.length) {
    console.log('');
    console.log(chalk.red(`  Invalid article number. Use 1-${lastNewsArticles.length}`));
    console.log('');
    return;
  }

  const newsArticle = lastNewsArticles[articleNum - 1];
  const content = await fetchArticleContent(newsArticle.link);

  if (content) {
    displayArticle(content, newsArticle.publisher);
  } else {
    console.log('');
    console.log(chalk.yellow('  Could not fetch article content.'));
    console.log(chalk.dim(`  Some sites block content extraction.`));
    console.log(chalk.dim(`  Link: ${newsArticle.link}`));
    console.log('');
  }
}

export function handleAddToWatchlist(input: string): void {
  const addMatch = input.match(/^add\s+(.+)$/i);
  if (!addMatch) {
    console.log('');
    console.log(chalk.red('  Usage: add <symbol> (e.g., add AAPL MSFT)'));
    console.log('');
    return;
  }

  const symbols = addMatch[1].split(/[\s,]+/).map(s => s.toUpperCase()).filter(s => /^[A-Z]{1,5}$/.test(s));
  if (symbols.length === 0) {
    console.log('');
    console.log(chalk.red('  Invalid symbol(s). Use 1-5 letter ticker symbols.'));
    console.log('');
    return;
  }

  const added = addToWatchlist(symbols);
  console.log('');
  if (added.length > 0) {
    console.log(chalk.green(`  Added to watchlist: ${added.join(', ')}`));
  } else {
    console.log(chalk.yellow(`  ${symbols.join(', ')} already in watchlist`));
  }
  console.log('');
}

export function handleRemoveFromWatchlist(input: string): void {
  const rmMatch = input.match(/^(?:rm|remove)\s+(.+)$/i);
  if (!rmMatch) {
    console.log('');
    console.log(chalk.red('  Usage: rm <symbol> (e.g., rm AAPL)'));
    console.log('');
    return;
  }

  const symbols = rmMatch[1].split(/[\s,]+/).map(s => s.toUpperCase()).filter(s => /^[A-Z]{1,5}$/.test(s));
  if (symbols.length === 0) {
    console.log('');
    console.log(chalk.red('  Invalid symbol(s). Use 1-5 letter ticker symbols.'));
    console.log('');
    return;
  }

  const removed = removeFromWatchlist(symbols);
  console.log('');
  if (removed.length > 0) {
    console.log(chalk.green(`  Removed from watchlist: ${removed.join(', ')}`));
  } else {
    console.log(chalk.yellow(`  ${symbols.join(', ')} not found in watchlist`));
  }
  console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
// Pulse Commands
// ═══════════════════════════════════════════════════════════════════════════

export async function showPulse(): Promise<void> {
  const pulse = await getMarketPulse();
  displayMarketPulse(pulse);
}

export function showPulseConfig(): void {
  const config = getPulseConfig();
  displayPulseConfig(config);
}

export function handlePulseSet(input: string): void {
  const setMatch = input.match(/^pulse\s+set\s+(\w+)\s+(.+)$/i);
  if (!setMatch) {
    console.log('');
    console.log(chalk.red('  Usage: pulse set <key> <value>'));
    console.log(chalk.dim('  Examples:'));
    console.log(chalk.dim('    pulse set vixThreshold 25'));
    console.log(chalk.dim('    pulse set moverThreshold 8'));
    console.log(chalk.dim('    pulse set showSectors false'));
    console.log('');
    return;
  }

  const key = setMatch[1] as keyof PulseConfig;
  const valueStr = setMatch[2];

  // Valid keys
  const validKeys: (keyof PulseConfig)[] = [
    'indexDropThreshold',
    'indexRiseThreshold',
    'vixThreshold',
    'moverThreshold',
    'showSectors',
    'showIndicators',
    'topMoversCount',
  ];

  if (!validKeys.includes(key)) {
    console.log('');
    console.log(chalk.red(`  Unknown setting: ${key}`));
    console.log(chalk.dim(`  Valid settings: ${validKeys.join(', ')}`));
    console.log('');
    return;
  }

  // Parse value based on key type
  let value: number | boolean;

  if (key === 'showSectors' || key === 'showIndicators') {
    // Boolean values
    if (valueStr.toLowerCase() === 'true' || valueStr === '1' || valueStr.toLowerCase() === 'yes') {
      value = true;
    } else if (valueStr.toLowerCase() === 'false' || valueStr === '0' || valueStr.toLowerCase() === 'no') {
      value = false;
    } else {
      console.log('');
      console.log(chalk.red(`  Invalid value for ${key}. Use true/false.`));
      console.log('');
      return;
    }
  } else {
    // Numeric values
    value = parseFloat(valueStr);
    if (isNaN(value) || value < 0) {
      console.log('');
      console.log(chalk.red(`  Invalid value for ${key}. Use a positive number.`));
      console.log('');
      return;
    }
  }

  const updates = { [key]: value } as Partial<PulseConfig>;
  const newConfig = updatePulseConfig(updates);

  console.log('');
  console.log(chalk.green(`  Updated ${key} to ${value}`));
  console.log(chalk.dim('  Run "pulse config" to see all settings.'));
  console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
// Screener Commands
// ═══════════════════════════════════════════════════════════════════════════

const VALID_PRESETS: ScreenerPreset[] = [
  'gainers', 'losers', 'active', 'trending', 'value', 'growth', 'dividend',
  'tech', 'healthcare', 'finance', 'energy', 'consumer', 'industrial',
];

export function parseScreenCommand(input: string): ScreenerPreset | 'help' | null {
  const match = input.match(/^screen(?:\s+(\w+))?$/i);
  if (!match) return null;

  const preset = match[1]?.toLowerCase();
  if (!preset) return 'help';

  if (VALID_PRESETS.includes(preset as ScreenerPreset)) {
    return preset as ScreenerPreset;
  }

  return null;
}

export async function showScreener(preset: ScreenerPreset): Promise<void> {
  const results = await runScreener(preset);

  if (!results) {
    console.log('');
    console.log(chalk.red(`  Error: Could not run screener "${preset}"`));
    console.log('');
    return;
  }

  displayScreenerResults(results);
}

export function showScreenerHelp(): void {
  const presets = getAvailablePresets();
  displayScreenerPresets(presets);
}

// ═══════════════════════════════════════════════════════════════════════════
// History Commands
// ═══════════════════════════════════════════════════════════════════════════

import { getHistory, searchHistory, getHistoryCommand, clearOldHistory } from '../db/history.js';
import { getAllGroups, getGroup, createGroup, deleteGroup, type ComparisonGroup } from '../db/groups.js';
import { drawBox, WIDTH } from './ui.js';

export function showHistory(limit: number = 20): void {
  const history = getHistory(limit);

  if (history.length === 0) {
    console.log('');
    console.log(chalk.dim('  No command history yet. Start using commands!'));
    console.log('');
    return;
  }

  console.log('');
  const lines: string[] = [];
  lines.push(chalk.dim('  #   Command'));
  lines.push(chalk.dim('  ' + '─'.repeat(52)));

  for (const [idx, entry] of history.entries()) {
    const num = chalk.cyan(`${(idx + 1).toString().padStart(3)}`);
    const cmd = entry.command.length > 45
      ? entry.command.slice(0, 42) + '...'
      : entry.command;
    lines.push(`  ${num}  ${chalk.white(cmd)}`);
  }

  drawBox('Command History', lines, WIDTH.COMPACT);

  console.log('');
  console.log(chalk.dim('  Tip: Use "!N" to re-run command N (e.g., "!3")'));
  console.log('');
}

export function showHistorySearch(query: string): void {
  const results = searchHistory(query);

  if (results.length === 0) {
    console.log('');
    console.log(chalk.dim(`  No commands matching "${query}"`));
    console.log('');
    return;
  }

  console.log('');
  console.log(chalk.cyan(`  Commands matching "${query}":`));
  console.log('');

  for (const [idx, entry] of results.entries()) {
    const num = chalk.dim(`${(idx + 1).toString().padStart(3)}.`);
    console.log(`  ${num} ${chalk.white(entry.command)}`);
  }

  console.log('');
}

export function getHistoryRerun(num: number): string | null {
  return getHistoryCommand(num);
}

export function clearHistory(): void {
  const deleted = clearOldHistory(0); // Clear all
  console.log('');
  console.log(chalk.green(`  Cleared ${deleted} history entries`));
  console.log('');
}

// ═══════════════════════════════════════════════════════════════════════════
// Group Commands
// ═══════════════════════════════════════════════════════════════════════════

export function showGroups(): void {
  const groups = getAllGroups();

  if (groups.length === 0) {
    console.log('');
    console.log(chalk.cyan('  No saved comparison groups'));
    console.log('');
    console.log(chalk.dim('  Save a group after comparing stocks:'));
    console.log(chalk.yellow('    cs AAPL MSFT GOOGL'));
    console.log(chalk.yellow('    group save tech-leaders'));
    console.log('');
    return;
  }

  console.log('');
  const lines: string[] = [];

  for (const group of groups) {
    const name = chalk.cyan(group.name.padEnd(18));
    const members = chalk.white(group.members.join(' '));
    const type = chalk.dim(`(${group.type})`);
    lines.push(`${name} ${members} ${type}`);
  }

  drawBox('Saved Groups', lines, WIDTH.STANDARD);

  console.log('');
  console.log(chalk.dim('  Load a group with: ') + chalk.yellow('group load <name>'));
  console.log('');
}

export function saveGroup(name: string, symbols: string[], type: 'stocks' | 'etfs' = 'stocks'): void {
  try {
    createGroup(name, symbols, type);
    console.log('');
    console.log(chalk.green(`  Saved group "${name}" with ${symbols.length} symbols`));
    console.log('');
  } catch {
    console.log('');
    console.log(chalk.red(`  Error: Could not save group "${name}"`));
    console.log(chalk.dim('    A group with this name may already exist.'));
    console.log('');
  }
}

export function loadGroup(name: string): string[] | null {
  const group = getGroup(name);
  return group?.members ?? null;
}

export function removeGroup(name: string): void {
  const deleted = deleteGroup(name);

  if (deleted) {
    console.log('');
    console.log(chalk.green(`  Deleted group "${name}"`));
    console.log('');
  } else {
    displayActionableError({
      message: `Group "${name}" not found`,
      suggestions: [
        'Check the group name for typos',
      ],
      tryCommands: [
        'groups',
      ],
    });
  }
}

// Re-export display functions that can be used directly
export { showWatchlist, showPortfolio, showHomeScreen, showHelp };
