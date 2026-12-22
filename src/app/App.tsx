/**
 * App Component
 *
 * Root Ink application component that manages
 * the main UI loop with input, output, and status.
 */

import React, { useState, useCallback } from 'react';
import { Box as InkBox, useInput, useApp, useStdin, useStdout } from 'ink';
import { AppProvider, useAppState } from './AppContext.js';
import { CommandInput } from '../components/input/CommandInput.js';
import { OutputStream } from '../components/output/OutputBlock.js';
import { ProcessingIndicator } from '../components/output/Spinner.js';
import { WelcomeScreen } from '../components/chrome/WelcomeScreen.js';
import { AnswerText } from '../components/output/AnswerText.js';
import { createTextBlock, createErrorBlock, createCommandEchoBlock, createComponentBlock } from './types.js';
import type { AppAction, ErrorOutputBlock, OutputBlock } from './types.js';
import {
  containsApiKey,
  COUNT_HELP,
  freeCommandsFor,
  isPriceAlert,
  type NewHolding,
  type Sale,
  isSentence,
  parseCount,
  parseHoldingRemoval,
  parseNewHoldings,
  parsePulseSetting,
  parseSale,
  PULSE_HELP,
  withoutWatchlistPhrase,
} from './parse.js';
import { createNothingFoundBlock, createUnknownSymbolBlock, findCompanyInLine } from './unknownSymbol.js';
import { POPULAR_SYMBOLS } from '../components/input/completions.js';
import { describeDatabaseError } from '../db/index.js';
import { addToHistory, getHistory } from '../db/history.js';
import { createGroup, deleteGroup, getAllGroups, getGroup } from '../db/groups.js';

// View Components
import { HelpScreen, usageFor } from '../views/screens/HelpScreen.js';
import { MarketBriefView } from '../views/market/MarketBrief.js';
import { MarketPulseView } from '../views/market/MarketPulse.js';
import { StockProfile } from '../views/stock/StockProfile.js';
import { StockComparisonView } from '../views/stock/StockComparison.js';
import { CompsView } from '../views/stock/CompsView.js';
import { NewsFeed } from '../views/news/NewsFeed.js';
import { ArticleView } from '../views/news/Article.js';
import { FilingsListView } from '../views/news/FilingsList.js';
import { WatchlistView } from '../views/portfolio/WatchlistView.js';
import { PortfolioView } from '../views/portfolio/PortfolioView.js';
import { ScreenerResultsView } from '../views/screener/ScreenerResults.js';
import { ResearchReportView } from '../views/research/ResearchReport.js';
import { EarningsReportView } from '../views/research/EarningsReport.js';
import { WhyExplanationView } from '../views/research/WhyExplanation.js';
import { FinancialsView } from '../views/research/FinancialsView.js';
import { HistoryView } from '../views/research/HistoryView.js';
import { ETFProfileView } from '../views/etf/ETFProfile.js';
import { ETFComparisonView } from '../views/etf/ETFComparison.js';
import { LiveModeView } from '../views/market/LiveMode.js';
import { OptionsChainView, OptionsOverviewView } from '../views/market/OptionsView.js';
import { CryptoListView, CryptoProfileView } from '../views/market/CryptoView.js';
import { StatsView } from '../views/debug/StatsView.js';
import { PreferencesView } from '../views/settings/PreferencesView.js';
import { RecallView } from '../views/chat/RecallView.js';

// Data Services
import { getMarketBrief } from '../services/brief.js';
import { getMarketPulse } from '../services/pulse.js';
import { getComps } from '../services/comps.js';
import { getCompanyProfile, compareStocks, getNewsFeed, fetchArticleContent, getQuote, getQuotes, findUnknownSymbols, getEventsCalendar, MAX_NEWS_SYMBOLS } from '../services/market.js';
import { getQuickTake } from '../services/quicktake.js';
import { getRelatedStocks, runScreener, getAvailablePresets } from '../services/screener.js';
import { generateResearchReport } from '../services/research.js';
import { generateEarningsReport } from '../services/earnings.js';
import { getETFProfile, compareETFs } from '../services/etf.js';
import { getRecentFilings, getFilingText, getCompanyInfo, SEC_OUTAGE } from '../services/sec.js';
import { storeFiling } from '../services/filingText.js';
import {
  previewAround,
  searchFTS,
  compareRiskFactors,
  getProcessedFilings,
  getSearchStats,
  type SearchResult,
} from '../services/rag/index.js';
import {
  addWebhook,
  removeWebhook,
  getWebhooks,
  testWebhook,
  getWebhookStats,
} from '../alerts/webhook.js';
import { getOptionsChain, getOptionsOverview } from '../services/options.js';
import { getCryptoProfile, getTopCryptos } from '../services/crypto.js';
import { explainMovement } from '../services/why.js';
import { getAsciiLogo } from '../services/logo.js';
import { getFinancialStatements } from '../services/financials.js';
import { getHistoricalAnalysis } from '../services/history.js';
import {
  exportWatchlistCSV,
  exportPortfolioCSV,
  exportPreferencesJSON,
  exportHistoryCSV,
} from '../services/export.js';
import { chat } from '../ai/agent.js';
import { getActiveModelLabel, isAIAvailable } from '../ai/client.js';
import { AIProviderError } from '../ai/errors.js';
import { getWatchlist, addToWatchlist, removeFromWatchlist } from '../db/watchlist.js';
import { addHolding, getHoldings, getPortfolio, removeHoldingsOf, sellShares, sharesOwned } from '../db/portfolio.js';
import { getPulseConfig, updatePulseConfig } from '../db/config.js';
import { getAllPreferences, deletePreference, clearAllPreferences } from '../db/preferences.js';
import { getRecentMessages, searchMessages, getAllSessions, getAllTrackedSymbols, extractSymbolsFromText } from '../db/memory.js';
import { formatMoney } from '../utils/format.js';
import { findSimilarCommands, KNOWN_COMMANDS, isNaturalLanguageInput } from '../utils/fuzzy.js';

// Command parsers (still needed)
import {
  parseStockCommand,
  parseReportCommand,
  parseEarningsCommand,
  parseETFCommand,
  parseCompareCommand,
  parseStockCompareCommand,
  parseCompsCommand,
  parseScreenCommand,
  parseWhyCommand,
  parseFinancialsCommand,
  parseHistoryCommand,
  isSymbol,
  splitList,
  toSymbol,
} from '../cli/commands.js';

// Shared state for article reading
let lastNewsArticles: Array<{ title: string; link: string; publisher: string; publishedAt: Date; symbols: string[] }> = [];
let lastFilings: Array<{ symbol: string; type: string; date: string; url: string; description?: string }> = [];
let lastFilingsSymbol = '';

// Track last refreshable command for 'r' shortcut
let lastRefreshableCommand = '';

// Commands that can be refreshed (data that changes over time)
const REFRESHABLE_COMMANDS = ['s', 'stock', 'w', 'watchlist', 'p', 'portfolio', 'pulse', 'b', 'brief', 'news', 'screen'];

// The last comparison, so "group save" can name it
let lastComparison: { symbols: string[]; type: 'stocks' | 'etfs' } | null = null;

// More columns than this don't fit next to each other
const MAX_STOCKS = 4;
const MAX_PEERS = 10;
const MAX_FUNDS = 3;

const TRY_AGAIN = 'Check your connection and try again in a minute';
const MAX_FILING_CHARS = 10_000;
const CLEAR_TERMINAL = '\x1b[2J\x1b[3J\x1b[H';

/** Say what failed, and blame the connection only when it isn't the database or the AI */
function createFailureBlock(message: string, error: unknown): ErrorOutputBlock {
  const databaseProblem = describeDatabaseError(error);
  if (databaseProblem) return createErrorBlock(databaseProblem);
  if (error instanceof AIProviderError) return createErrorBlock(error.message, undefined, ['setup']);
  if (error instanceof Error && error.message === SEC_OUTAGE) return createErrorBlock(SEC_OUTAGE);
  return createErrorBlock(message, [TRY_AGAIN]);
}

/** The symbols "news watchlist" and "news portfolio" stand for; undefined for anything else */
function getOwnSymbols(list: string | undefined): string[] | undefined {
  if (list === 'watchlist') return getWatchlist();
  if (list === 'portfolio') return getHoldings().map(holding => holding.symbol);
  return undefined;
}

/** The symbols in a question. Lowercase words count only when they're familiar and not too short to be a word. */
function findSymbols(question: string): string[] {
  const familiar = splitList(question.toLowerCase())
    .map(word => word.replace(/[?!.:;]+$/, ''))
    .filter(word => word.length > 2 && isFamiliarSymbol(toSymbol(word)));
  return [...new Set([...extractSymbolsFromText(question), ...familiar.map(toSymbol)])];
}

/** Symbols that are surely meant as symbols, even in lowercase */
function isFamiliarSymbol(symbol: string): boolean {
  return POPULAR_SYMBOLS.includes(symbol)
    || getWatchlist().includes(symbol)
    || getHoldings().some(holding => holding.symbol === symbol);
}

interface AppProps {
  version: string;
  /** A newer version to install, if there is one */
  newVersion?: string | null;
  /** Open the setup wizard */
  onSetup: () => void;
}

function AppInner({ version, newVersion, onSetup }: AppProps): React.ReactElement {
  const { state, dispatch } = useAppState();
  const { exit } = useApp();
  const { write } = useStdout();
  const { isRawModeSupported } = useStdin();
  const [abortController, setAbortController] = useState<AbortController | null>(null);

  // Track if we should handle the 'r' key for refresh
  const [pendingRefresh, setPendingRefresh] = useState(false);

  const clearScreen = useCallback(() => {
    write(CLEAR_TERMINAL);
    dispatch({ type: 'SET_LIVE', symbols: null });
    dispatch({ type: 'CLEAR_OUTPUT' });
  }, [write, dispatch]);

  useInput((input, key) => {
    if (key.ctrl && input === 'c') {
      if (state.processing.isProcessing) {
        abortController?.abort();
        dispatch({ type: 'CANCEL_OPERATION' });
        dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock('Operation cancelled', 'warning') });
      } else {
        exit();
      }
    }
    if (key.ctrl && input === 'l') clearScreen();
    // Ctrl+R to refresh last command
    if (key.ctrl && input === 'r' && !state.processing.isProcessing) {
      if (lastRefreshableCommand) {
        setPendingRefresh(true);
      } else {
        dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock('No command to refresh. Run a command first (e.g., s AAPL)', 'warning') });
      }
    }
  }, { isActive: isRawModeSupported });

  // Handle pending refresh outside of useInput to avoid async issues
  React.useEffect(() => {
    if (pendingRefresh && lastRefreshableCommand) {
      setPendingRefresh(false);
      handleSubmit(lastRefreshableCommand);
    }
  }, [pendingRefresh]);

  const handleSubmit = useCallback(async (command: string) => {
    const trimmed = command.trim();
    if (!trimmed) return;

    if (['setup', 'config'].includes(trimmed.toLowerCase())) {
      onSetup();
      return;
    }

    if (['clear', 'home'].includes(trimmed.toLowerCase())) {
      clearScreen();
      return;
    }

    if (containsApiKey(trimmed)) {
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createErrorBlock('That looks like an API key, so it was not saved or sent', ['Add your key in setup instead'], ['setup']),
      });
      return;
    }

    // Live mode can be taller than the window, and what scrolled off can't be erased line by line
    if (state.ui.liveSymbols) clearScreen();
    dispatch({ type: 'APPEND_OUTPUT', block: createCommandEchoBlock(trimmed) });
    dispatch({ type: 'SHOW_WELCOME', show: false });

    if (!['exit', 'quit', 'q', 'help', '?', 'history'].includes(trimmed.toLowerCase())) {
      try { addToHistory(trimmed); } catch { /* ignore */ }
    }

    dispatch({ type: 'START_PROCESSING', operation: trimmed });
    const controller = new AbortController();
    setAbortController(controller);

    // A cancelled command may still finish in the background; nothing it does shows up any more
    const dispatchUnlessCancelled = (action: AppAction): void => {
      if (!controller.signal.aborted) dispatch(action);
    };

    try {
      await routeCommand(trimmed, dispatchUnlessCancelled, controller.signal);
    } catch (error) {
      if ((error as Error).name !== 'AbortError') {
        dispatchUnlessCancelled({
          type: 'APPEND_OUTPUT',
          block: createErrorBlock(
            describeDatabaseError(error) ?? ((error as Error).message || 'An error occurred'),
            undefined,
            [error instanceof AIProviderError ? 'setup' : 'help']
          ),
        });
      }
    } finally {
      if (!controller.signal.aborted) {
        dispatch({ type: 'STOP_PROCESSING' });
        setAbortController(null);
      }
    }
  }, [dispatch, onSetup, clearScreen, state.ui.liveSymbols]);

  const modelName = getActiveModelLabel() ?? 'no AI yet (type setup)';

  return (
    <InkBox flexDirection="column" width="100%">
      {state.ui.showWelcome && state.output.blocks.length === 0 && (
        <WelcomeScreen version={version} newVersion={newVersion} hasAI={isAIAvailable()} />
      )}
      <OutputStream blocks={state.output.blocks} streamingContent={state.output.streamingContent} isStreaming={state.output.isStreaming} />
      {state.ui.liveSymbols && <LiveModeView symbols={state.ui.liveSymbols} onExit={clearScreen} />}
      {state.processing.isProcessing && (
        <ProcessingIndicator operation={state.processing.currentOperation || 'Processing...'} />
      )}
      <InkBox marginTop={1} />
      <CommandInput onSubmit={handleSubmit} disabled={state.processing.isProcessing} modelName={modelName} showBorder={true} showHints={true} width="terminal" placeholder={isAIAvailable() ? undefined : 'Type a command, like s AAPL'} />
    </InkBox>
  );
}

type Dispatch = (action: AppAction) => void;

async function routeCommand(command: string, dispatch: Dispatch, signal: AbortSignal): Promise<void> {
  const originalCommand = withoutWatchlistPhrase(command.trim(), isFamiliarSymbol);
  const trimmed = originalCommand.toLowerCase();
  const parts = trimmed.split(/\s+/);
  const cmd = parts[0];
  const show = (block: OutputBlock): void => dispatch({ type: 'APPEND_OUTPUT', block });

  // Holdings read like sentences, so they come first
  const newHoldings = parseNewHoldings(originalCommand);
  if (newHoldings) {
    if ('problem' in newHoldings) show(createErrorBlock(newHoldings.problem));
    else for (const holding of newHoldings) show(await saveHolding(holding, signal));
    return;
  }
  const sale = parseSale(originalCommand);
  if (sale) {
    show('problem' in sale ? createErrorBlock(sale.problem) : recordSale(sale));
    return;
  }
  const holdingsToRemove = parseHoldingRemoval(originalCommand);
  if (holdingsToRemove) {
    show(removeHoldings(holdingsToRemove));
    return;
  }

  if (isPriceAlert(originalCommand)) {
    const [symbol = 'NVDA'] = findSymbols(originalCommand);
    show(createErrorBlock("DevFolio can't alert you at a price you choose, so nothing was set", [
      'It can report drops of 5%, jumps of 8% and upcoming earnings of the stocks you watch or own',
      'It checks them while the app is open and sends alerts to a webhook',
    ], [`add ${symbol}`, 'alert webhook add <url>', `live ${symbol}`]));
    return;
  }

  if (isSentence(originalCommand)) {
    await askAI(originalCommand, dispatch, signal);
    return;
  }

  // Track refreshable commands for 'r' shortcut
  if (REFRESHABLE_COMMANDS.includes(cmd)) {
    lastRefreshableCommand = originalCommand;
  }

  // Utility commands
  if (['help', '?', 'tutorial'].includes(cmd)) {
    show(createComponentBlock(<HelpScreen showAll={parts[1] === 'all'} />));
    return;
  }

  if (['quit', 'q', 'exit'].includes(trimmed)) {
    process.exit(0);
  }

  // Brief
  if (cmd === 'b' || cmd === 'brief') {
    try {
      const brief = await getMarketBrief();
      dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<MarketBriefView brief={brief} />) });
    } catch (error) {
      show(createFailureBlock('Failed to load market brief', error));
    }
    return;
  }

  // Pulse
  if (cmd === 'pulse') {
    if (['config', 'set'].includes(parts[1]) && parts[2]) {
      const setting = parsePulseSetting(parts[2], parts[3]);
      if ('problem' in setting) {
        show(createErrorBlock(setting.problem, PULSE_HELP));
        return;
      }
      updatePulseConfig(setting.updates);
      show(createTextBlock(`Updated ${parts[2]} to ${parts[3]}`, 'success'));
    } else if (parts[1] === 'set') {
      show(createErrorBlock('Say what to change', PULSE_HELP));
    } else if (parts[1] === 'config') {
      const config = getPulseConfig();
      show(createTextBlock(
        `Pulse Configuration:\n` +
        `  drop    ${config.indexDropThreshold}%  Index Drop Alert\n` +
        `  rise    ${config.indexRiseThreshold}%  Index Rise Alert\n` +
        `  vix     ${config.vixThreshold}  VIX Alert\n` +
        `  mover   ${config.moverThreshold}%  Mover Threshold\n\n` +
        `Change one with: pulse set vix 25`,
        'info'
      ));
    } else {
      try {
        const pulse = await getMarketPulse();
        dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<MarketPulseView pulse={pulse} />) });
      } catch (error) {
        show(createFailureBlock('Failed to load market pulse', error));
      }
    }
    return;
  }

  // Stock lookup
  const stockCmd = parseStockCommand(originalCommand);
  if (stockCmd) {
    try {
      const [profile, relatedStocks] = await Promise.all([
        getCompanyProfile(stockCmd.symbol, stockCmd.timeframe),
        getRelatedStocks(stockCmd.symbol),
      ]);
      if (!profile) {
        show(await createNothingFoundBlock(stockCmd.symbol, 's', `No price for ${stockCmd.symbol} right now`));
        return;
      }
      // Fetch quick take and logo in parallel (logo uses website from profile)
      const [{ quickTake, aiError }, logo] = await Promise.all([
        getQuickTake(profile),
        getAsciiLogo(stockCmd.symbol, profile.website),
      ]);
      dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<StockProfile profile={profile} quickTake={quickTake} aiError={aiError} relatedStocks={relatedStocks} timeframe={stockCmd.timeframe} logo={logo} />) });
    } catch (error) {
      show(createFailureBlock(`Failed to load ${stockCmd.symbol}`, error));
    }
    return;
  }

  // Comps
  const compsSymbols = parseCompsCommand(originalCommand);
  if (compsSymbols) {
    const [symbol, ...ownPeers] = compsSymbols;
    if (ownPeers.length > MAX_PEERS) {
      show(createErrorBlock(`Choose up to ${MAX_PEERS} peers`, ['For example: comps KO PEP MNST KDP']));
      return;
    }
    try {
      const comps = await getComps(symbol, ownPeers);
      if (!comps) {
        show(createErrorBlock(`Symbol not found: ${symbol}`, ['Check the spelling']));
        return;
      }
      const missing = ownPeers.filter(peer => !comps.peers.some(found => found.symbol === peer));
      if (missing.length > 0) show(createErrorBlock(`Symbol not found: ${missing.join(', ')}`, ['Check the spelling']));
      if (comps.peers.length === 0) {
        show(createErrorBlock(`No similar companies found for ${symbol}`, [`Name some yourself: comps ${symbol} AAPL MSFT`, `For a fund: compare ${symbol} VTI`]));
        return;
      }
      show(createComponentBlock(<CompsView comps={comps} />));
    } catch (error) {
      show(createFailureBlock(`Failed to load comps for ${symbol}`, error));
    }
    return;
  }

  // Compare stocks
  const stockCompareSymbols = parseStockCompareCommand(originalCommand);
  if (stockCompareSymbols) {
    if (stockCompareSymbols.length < 2 || stockCompareSymbols.length > MAX_STOCKS) {
      show(createErrorBlock(`Compare 2 to ${MAX_STOCKS} different stocks at a time`, ['For example: cs AAPL MSFT NVDA']));
      return;
    }
    try {
      const stocks = await compareStocks(stockCompareSymbols);
      const found = stocks.map(stock => stock.symbol);
      const missing = stockCompareSymbols.filter(symbol => !found.includes(symbol));
      if (missing.length > 0) show(createErrorBlock(`Symbol not found: ${missing.join(', ')}`, ['Check the spelling']));
      if (found.length < 2) return;

      lastComparison = { symbols: found, type: 'stocks' };
      show(createComponentBlock(<StockComparisonView stocks={stocks} />));
    } catch (error) {
      show(createFailureBlock('Failed to compare stocks', error));
    }
    return;
  }

  // News
  if (cmd === 'n' || cmd === 'news') {
    const ownSymbols = getOwnSymbols(parts[1]);
    if (ownSymbols?.length === 0) {
      show(createErrorBlock(`Your ${parts[1]} is empty`, undefined, [parts[1] === 'watchlist' ? 'add AAPL' : 'add 10 AAPL at 150']));
      return;
    }
    const requested = [...new Set(ownSymbols ?? splitList(parts.slice(1).join(' ')).map(toSymbol))];
    const symbols = requested.slice(0, MAX_NEWS_SYMBOLS);
    try {
      const articles = await getNewsFeed(symbols);
      lastNewsArticles = articles;
      show(createComponentBlock(<NewsFeed articles={articles} symbols={symbols} leftOut={requested.slice(MAX_NEWS_SYMBOLS)} />));
    } catch (error) {
      show(createFailureBlock('Failed to load news', error));
    }
    return;
  }

  // Read article
  if (cmd === 'read') {
    const num = parseInt(parts[1], 10);
    if (!isNaN(num) && num > 0 && num <= lastNewsArticles.length) {
      const article = lastNewsArticles[num - 1];
      try {
        const content = await fetchArticleContent(article.link);
        if (content) {
          dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<ArticleView article={content} url={article.link} />) });
        } else {
          dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(`Could not fetch article. Visit: ${article.link}`, 'warning') });
        }
      } catch {
        dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(`Could not fetch article. Visit: ${article.link}`, 'warning') });
      }
    } else {
      dispatch({ type: 'APPEND_OUTPUT', block: createErrorBlock('Invalid article number', ['Use "news" to see available articles']) });
    }
    return;
  }

  // Watchlist
  if (cmd === 'w' || cmd === 'watchlist') {
    try {
      const symbols = getWatchlist();
      const held = getHoldings().map(holding => holding.symbol);
      const [quotes, calendar] = await Promise.all([
        getQuotes(symbols),
        getEventsCalendar([...new Set([...symbols, ...held])]),
      ]);
      dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<WatchlistView quotes={quotes} calendar={calendar} />) });
    } catch (error) {
      show(createFailureBlock('Failed to load watchlist', error));
    }
    return;
  }

  // Portfolio
  if (cmd === 'p' || cmd === 'portfolio') {
    try {
      const portfolio = await getPortfolio();
      dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<PortfolioView portfolio={portfolio} />) });
    } catch (error) {
      show(createFailureBlock('Failed to load portfolio', error));
    }
    return;
  }

  // Add to watchlist
  if (cmd === 'add') {
    const words = splitList(parts.slice(1).join(' '));
    if (words.length === 0) {
      show(createErrorBlock('Missing symbol', ['Usage: add AAPL MSFT', 'For shares you own: add 10 AAPL at 150']));
      return;
    }

    if (words.some(isNumber)) {
      show(createErrorBlock('Nothing was added', ['For shares you own: add 10 AAPL at 150, 5 KO at 60', 'For your watchlist: add AAPL KO']));
      return;
    }

    const symbols = [...new Set(words.filter(isSymbol).map(toSymbol))];
    // Catch typos, but don't refuse a symbol just because it can't be checked right now
    const missing = symbols.length > 0 ? await findUnknownSymbols(symbols).catch(() => null) : [];
    signal.throwIfAborted();

    const known = symbols.filter(symbol => !missing?.includes(symbol));
    const added = addToWatchlist(known);
    const alreadyThere = known.filter(symbol => !added.includes(symbol));
    const unknown = [...words.filter(word => !isSymbol(word)), ...(missing ?? [])];

    if (added.length > 0) {
      const note = missing ? '' : '. The spelling could not be checked right now.';
      show(createTextBlock(`Added ${added.join(', ')} to watchlist${note}`, 'success'));
    }
    if (alreadyThere.length > 0) show(createTextBlock(`Already on your watchlist: ${alreadyThere.join(', ')}`, 'info'));
    for (const name of unknown) show(await createUnknownSymbolBlock(name, 'add'));
    return;
  }

  // Remove from watchlist
  if (cmd === 'rm' || cmd === 'remove') {
    const words = splitList(parts.slice(1).join(' '));
    if (words.some(isNumber)) {
      show(createErrorBlock('Nothing was removed', ['For shares you own: rm 5 AAPL', 'For your watchlist: rm AAPL KO']));
      return;
    }

    const symbols = words.map(toSymbol);
    if (symbols.length === 0) {
      show(createErrorBlock('Missing symbol', ['Usage: rm AAPL', 'For shares you own: rm AAPL from portfolio']));
      return;
    }

    const removed = removeFromWatchlist(symbols);
    const missing = symbols.filter(symbol => !removed.includes(symbol));
    const owned = missing.filter(symbol => getHoldings().some(holding => holding.symbol === symbol));

    if (removed.length > 0) show(createTextBlock(`Removed ${removed.join(', ')} from watchlist`, 'success'));
    if (missing.length > 0) show(createTextBlock(`Not on your watchlist: ${missing.join(', ')}`, 'warning'));
    if (owned.length > 0) show(createTextBlock(`To remove the shares you own: rm ${owned.join(' ')} from portfolio`, 'info'));
    return;
  }

  // Screener - normalize 'sc' to 'screen' for parsing
  const normalizedScreenCmd = originalCommand.replace(/^sc(\s|$)/i, 'screen$1');
  const screenCmd = parseScreenCommand(normalizedScreenCmd);
  if (screenCmd !== null) {
    if (screenCmd === 'help') {
      const presets = getAvailablePresets();
      const presetList = presets.map(p => `  ${p.id}: ${p.description}`).join('\n');
      dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(`Available screeners:\n${presetList}`, 'info') });
    } else {
      try {
        const results = await runScreener(screenCmd);
        if (!results) {
          dispatch({ type: 'APPEND_OUTPUT', block: createErrorBlock('Screener returned no results', ['Try a different preset']) });
          return;
        }
        dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<ScreenerResultsView screener={results} />) });
      } catch (error) {
        show(createFailureBlock('Failed to run screener', error));
      }
    }
    return;
  }

  // Research report
  const reportSymbol = parseReportCommand(originalCommand);
  if (reportSymbol) {
    const report = await generateResearchReport(reportSymbol);
    if (!report) {
      show(await createNothingFoundBlock(reportSymbol, cmd, `No data for a report on ${reportSymbol}`));
      return;
    }
    dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<ResearchReportView report={report} />) });
    return;
  }

  // Earnings report
  const earningsSymbol = parseEarningsCommand(originalCommand);
  if (earningsSymbol) {
    try {
      const report = await generateEarningsReport(earningsSymbol);
      if (!report) {
        show(await createNothingFoundBlock(earningsSymbol, cmd, `No earnings for ${earningsSymbol}`));
        return;
      }
      dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<EarningsReportView report={report} />) });
    } catch (error) {
      show(createFailureBlock('Failed to generate earnings report', error));
    }
    return;
  }

  // ETF lookup
  const etfSymbol = parseETFCommand(originalCommand);
  if (etfSymbol) {
    try {
      const etf = await getETFProfile(etfSymbol);
      if (!etf) {
        dispatch({ type: 'APPEND_OUTPUT', block: createErrorBlock(`ETF not found: ${etfSymbol}`, [`For a company, use: s ${etfSymbol}`]) });
        return;
      }
      dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<ETFProfileView etf={etf} />) });
    } catch (error) {
      show(createFailureBlock(`Failed to load ${etfSymbol}`, error));
    }
    return;
  }

  // Compare ETFs
  const compareSymbols = parseCompareCommand(originalCommand);
  if (compareSymbols) {
    if (compareSymbols.length < 2 || compareSymbols.length > MAX_FUNDS) {
      show(createErrorBlock(`Compare 2 to ${MAX_FUNDS} different funds at a time`, ['For example: compare VTI VOO SPY']));
      return;
    }
    try {
      const etfs = await compareETFs(compareSymbols);
      const found = etfs.map(etf => etf.symbol);
      const missing = compareSymbols.filter(symbol => !found.includes(symbol));
      if (missing.length > 0) {
        show(createErrorBlock(`Not a fund: ${missing.join(', ')}`, [`To compare stocks, use: cs ${compareSymbols.join(' ')}`]));
      }
      if (found.length < 2) return;

      lastComparison = { symbols: found, type: 'etfs' };
      show(createComponentBlock(<ETFComparisonView etfs={etfs} />));
    } catch (error) {
      show(createFailureBlock('Failed to compare ETFs', error));
    }
    return;
  }

  // SEC Filings
  if (cmd === 'filings' || cmd === 'sec') {
    const symbol = parts[1] ? toSymbol(parts[1]) : undefined;
    const subCmd = parts[2];

    if (!symbol) {
      dispatch({ type: 'APPEND_OUTPUT', block: createErrorBlock('Missing symbol', ['Usage: filings AAPL', 'Usage: filings AAPL search <query>', 'Usage: filings AAPL risks']) });
      return;
    }

    // filings <SYM> search <query>
    if (subCmd === 'search' && parts.length > 3) {
      const query = parts.slice(3).join(' ');
      const results = searchFTS(query, { symbol, limit: 10 });

      if (results.length === 0) {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Filing Search: ${symbol}\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            `No results found for "${query}"\n\n` +
            `Tip: Use "filings ${symbol} cache" to index filings first.`,
            'warning'
          ),
        });
      } else {
        const output = results.map((r, i) => {
          const preview = previewAround(r.content, query);
          return `${i + 1}. [${r.form}] ${r.sectionName} (${r.filingDate})\n   ${preview}`;
        }).join('\n\n');

        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Filing Search: ${symbol} - ${query}\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            output + '\n\n' +
            `Found ${results.length} matching passages.`,
            'normal'
          ),
        });
      }
      return;
    }

    // filings <SYM> risks
    if (subCmd === 'risks') {
      const results = compareRiskFactors(symbol);

      if (results.length === 0) {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Risk Factors: ${symbol}\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            'No risk factors found.\n\n' +
            `Tip: Use "filings ${symbol} cache" to index filings first.`,
            'warning'
          ),
        });
      } else {
        const output = results.map((r, i) => {
          const preview = r.content.substring(0, 300).replace(/\n/g, ' ') + '...';
          return `[${r.form} - ${r.filingDate}]\n${preview}`;
        }).join('\n\n' + String.fromCharCode(0x2500).repeat(30) + '\n\n');

        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Risk Factors Comparison: ${symbol}\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            output,
            'normal'
          ),
        });
      }
      return;
    }

    // filings <SYM> cache
    if (subCmd === 'cache') {
      dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(`Caching filings for ${symbol}...`, 'info') });

      try {
        const filings = await getRecentFilings(symbol);
        let cached = 0;

        for (const filing of filings.slice(0, 5)) { // Cache up to 5 most recent
          signal.throwIfAborted();
          try {
            if (await storeFiling(symbol, filing) !== null) cached++;
          } catch {
            // Skip filings that can't be fetched
          }
        }

        if (cached === 0) {
          show(createErrorBlock(`No filings could be cached for ${symbol}`, [`See what there is: filings ${symbol}`]));
          return;
        }

        const stats = getSearchStats();
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Filing Cache: ${symbol}\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            `Cached ${cached} filings.\n\n` +
            `Total indexed: ${stats.filingCount} filings, ${stats.chunkCount} passages\n` +
            `Symbols: ${stats.symbolCount}`,
            'success'
          ),
        });
      } catch (error) {
        show(createFailureBlock(`Failed to cache filings for ${symbol}`, error));
      }
      return;
    }

    // filings <SYM> stats
    if (subCmd === 'stats') {
      const processed = getProcessedFilings(symbol);
      const stats = getSearchStats();

      if (processed.length === 0) {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Filing Stats: ${symbol}\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            'No filings cached for this symbol.\n\n' +
            `Use "filings ${symbol} cache" to index filings.`,
            'info'
          ),
        });
      } else {
        const output = processed.map(f =>
          `  ${f.form.padEnd(8)} ${f.filingDate}  (${f.chunkCount} passages)`
        ).join('\n');

        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Filing Stats: ${symbol}\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            `Cached filings:\n${output}\n\n` +
            `Global: ${stats.filingCount} filings, ${stats.chunkCount} passages across ${stats.symbolCount} symbols`,
            'info'
          ),
        });
      }
      return;
    }

    // Default: list filings
    try {
      const [filings, companyInfo] = await Promise.all([
        getRecentFilings(symbol),
        getCompanyInfo(symbol),
      ]);
      if (!companyInfo) {
        const name = parts.slice(1).join(' ');
        show(await createNothingFoundBlock(name, cmd, `The SEC has no filings for ${symbol}. It covers companies listed in the US.`));
        return;
      }
      lastFilings = filings.map(f => ({ symbol, type: f.form, date: f.filingDate, url: f.fileUrl, description: f.description }));
      lastFilingsSymbol = symbol;
      dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<FilingsListView symbol={symbol} filings={filings} companyInfo={companyInfo} />) });
    } catch (error) {
      show(createFailureBlock(`Failed to load filings for ${symbol}`, error));
    }
    return;
  }

  // Read filing
  if (cmd === 'filing') {
    const num = parseInt(parts[1], 10);
    if (!isNaN(num) && num > 0 && num <= lastFilings.length) {
      const filing = lastFilings[num - 1];
      try {
        const text = await getFilingText({ form: filing.type, filingDate: filing.date, fileUrl: filing.url } as any);
        if (text) {
          dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(text.substring(0, MAX_FILING_CHARS) + (text.length > MAX_FILING_CHARS ? `\n\nRead the rest at ${filing.url}` : ''), 'normal') });
        } else {
          dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(`Could not fetch filing. Visit: ${filing.url}`, 'warning') });
        }
      } catch {
        dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(`Could not fetch filing. Visit: ${filing.url}`, 'warning') });
      }
    } else {
      dispatch({ type: 'APPEND_OUTPUT', block: createErrorBlock('Invalid filing number', ['Use "filings SYMBOL" to see available filings']) });
    }
    return;
  }

  // Why command - explain stock movement
  const whySymbol = parseWhyCommand(originalCommand);
  if (whySymbol) {
    const explanation = await explainMovement(whySymbol);
    if (!explanation) {
      show(await createNothingFoundBlock(whySymbol, cmd, `No price for ${whySymbol} right now`));
      return;
    }
    dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<WhyExplanationView explanation={explanation} />) });
    return;
  }

  // Financials command - financial statements
  const financialsResult = parseFinancialsCommand(originalCommand);
  if (financialsResult) {
    try {
      const statements = await getFinancialStatements(financialsResult.symbol, financialsResult.period);
      if (!statements) {
        show(await createNothingFoundBlock(financialsResult.symbol, cmd, `No financial statements for ${financialsResult.symbol}`));
        return;
      }
      dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<FinancialsView statements={statements} statementType={financialsResult.type} />) });
    } catch (error) {
      show(createFailureBlock(`Failed to load financials for ${financialsResult.symbol}`, error));
    }
    return;
  }

  // History command - comprehensive historical analysis
  const historyResult = parseHistoryCommand(originalCommand);
  if (historyResult) {
    try {
      const analysis = await getHistoricalAnalysis(historyResult.symbol, historyResult.period);
      if (!analysis) {
        show(await createNothingFoundBlock(historyResult.symbol, cmd, `No history for ${historyResult.symbol}`));
        return;
      }
      dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<HistoryView analysis={analysis} />) });
    } catch (error) {
      show(createFailureBlock(`Failed to load history for ${historyResult.symbol}`, error));
    }
    return;
  }

  // Options command
  if (cmd === 'options' || cmd === 'chain') {
    const symbol = parts[1] ? toSymbol(parts[1]) : undefined;
    const expiry = parts[2];
    if (!symbol || (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry))) {
      show(await findCompanyInLine(originalCommand) ?? createErrorBlock('Usage: options AAPL, or chain AAPL 2027-01-15'));
      return;
    }

    if (cmd === 'options') {
      const overview = await getOptionsOverview(symbol);
      show(overview
        ? createComponentBlock(<OptionsOverviewView overview={overview} />)
        : await createNothingFoundBlock(symbol, cmd, `${symbol} has no options`));
      return;
    }

    const chain = await getOptionsChain(symbol, expiry);
    show(chain
      ? createComponentBlock(<OptionsChainView chain={chain} />)
      : await createNothingFoundBlock(symbol, cmd, `${symbol} has no options`));
    return;
  }

  // Crypto command
  if (cmd === 'crypto' || cmd === 'c') {
    // An outage throws an error written for the user
    if (parts[1]) {
      const symbol = parts[1].toUpperCase();
      const profile = await getCryptoProfile(symbol);
      show(profile
        ? createComponentBlock(<CryptoProfileView profile={profile} />)
        : createErrorBlock(`Unknown coin: ${symbol}`, ['Check the symbol, e.g. c BTC']));
      return;
    }

    show(createComponentBlock(<CryptoListView quotes={await getTopCryptos(50)} />));
    return;
  }

  // Saved comparison groups
  if (cmd === 'groups' || cmd === 'group') {
    const [, action = 'list', name] = parts;

    if (action === 'save' && name) {
      if (!lastComparison) {
        dispatch({ type: 'APPEND_OUTPUT', block: createErrorBlock('Nothing to save yet', ['Compare stocks first: cs AAPL MSFT']) });
        return;
      }
      if (getGroup(name)) {
        dispatch({ type: 'APPEND_OUTPUT', block: createErrorBlock(`There is already a group called "${name}"`, [`Remove it first: group rm ${name}`]) });
        return;
      }
      createGroup(name, lastComparison.symbols, lastComparison.type);
      dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(`Saved ${lastComparison.symbols.join(', ')} as "${name}"`, 'success') });
      return;
    }

    if (action === 'load' && name) {
      const group = getGroup(name);
      if (!group) {
        dispatch({ type: 'APPEND_OUTPUT', block: createErrorBlock(`No group called "${name}"`, ['Type "groups" to see yours']) });
        return;
      }
      await routeCommand(`${group.type === 'etfs' ? 'compare' : 'cs'} ${group.members.join(' ')}`, dispatch, signal);
      return;
    }

    if ((action === 'rm' || action === 'delete') && name) {
      dispatch({
        type: 'APPEND_OUTPUT',
        block: deleteGroup(name)
          ? createTextBlock(`Removed group "${name}"`, 'success')
          : createErrorBlock(`No group called "${name}"`, ['Type "groups" to see yours']),
      });
      return;
    }

    const groups = getAllGroups();
    const list = groups.map(group => `  ${group.name.padEnd(16)} ${group.members.join(', ')}`).join('\n');
    dispatch({
      type: 'APPEND_OUTPUT',
      block: createTextBlock(
        groups.length > 0
          ? `Saved groups\n${list}\n\nOpen one with: group load ${groups[0].name}`
          : 'No saved groups yet. Compare stocks (cs AAPL MSFT), then type: group save tech',
        'info'
      ),
    });
    return;
  }

  // Command history
  if (cmd === 'history') {
    const count = parseCount(parts[1], 20);
    if (count === null) {
      show(createErrorBlock(`Can't list "${parts[1]}" commands`, [COUNT_HELP, 'For a company: hist AAPL']));
      return;
    }
    const commands = getHistory(count).reverse();
    dispatch({
      type: 'APPEND_OUTPUT',
      block: createTextBlock(
        commands.length > 0
          ? `Recent commands (press the up arrow to reuse one)\n${commands.map(entry => `  ${entry.command}`).join('\n')}`
          : 'No commands yet',
        'info'
      ),
    });
    return;
  }

  // Alerts command
  if (cmd === 'alerts' || cmd === 'alert') {
    const subCmd = parts[1]?.toLowerCase();
    const arg = parts[2];

    // alert webhook add <url>
    if (subCmd === 'webhook' && parts[2]?.toLowerCase() === 'add' && parts[3]) {
      const [url, ...nameWords] = originalCommand.split(/\s+/).slice(3);
      const name = nameWords.join(' ') || undefined;

      try {
        const webhook = addWebhook(url, name);
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Webhook Added\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            `ID: ${webhook.id}\n` +
            `URL: ${webhook.url}\n` +
            (webhook.name ? `Name: ${webhook.name}\n` : '') +
            `\nUse "alert webhook test ${webhook.id}" to verify.`,
            'success'
          ),
        });
      } catch (error) {
        show(createErrorBlock(
          describeDatabaseError(error) ?? (error as Error).message,
          ['Example: alert webhook add https://example.com/hook']
        ));
      }
      return;
    }

    // alert webhook list
    if (subCmd === 'webhook' && (!parts[2] || parts[2].toLowerCase() === 'list')) {
      const webhooks = getWebhooks();
      const stats = getWebhookStats();

      if (webhooks.length === 0) {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Webhooks\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            'No webhooks configured.\n\n' +
            'Add a webhook:\n' +
            '  alert webhook add <url> [name]',
            'info'
          ),
        });
      } else {
        const output = webhooks.map(w => {
          const status = w.enabled ? (w.failCount >= 3 ? '[!]' : '[+]') : '[-]';
          const name = w.name ? ` (${w.name})` : '';
          return `  ${status} #${w.id}${name}\n      ${w.url}`;
        }).join('\n');

        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(
            `Webhooks (${stats.enabled}/${stats.total} active)\n` +
            String.fromCharCode(0x2500).repeat(40) + '\n\n' +
            output + '\n\n' +
            '[+] enabled  [-] disabled  [!] failing',
            'normal'
          ),
        });
      }
      return;
    }

    // alert webhook remove <id>
    if (subCmd === 'webhook' && parts[2]?.toLowerCase() === 'remove' && parts[3]) {
      const id = parseInt(parts[3], 10);
      if (isNaN(id)) {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createErrorBlock('Invalid webhook ID', ['Usage: alert webhook remove <id>']),
        });
        return;
      }

      if (removeWebhook(id)) {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(`Webhook #${id} removed.`, 'success'),
        });
      } else {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createErrorBlock(`Webhook #${id} not found`, ['Use "alert webhook list" to see webhooks']),
        });
      }
      return;
    }

    // alert webhook test <id>
    if (subCmd === 'webhook' && parts[2]?.toLowerCase() === 'test' && parts[3]) {
      const id = parseInt(parts[3], 10);
      if (isNaN(id)) {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createErrorBlock('Invalid webhook ID', ['Usage: alert webhook test <id>']),
        });
        return;
      }

      dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock('Testing webhook...', 'info') });

      const result = await testWebhook(id);
      if (result.success) {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createTextBlock(`Webhook #${id} test successful!`, 'success'),
        });
      } else {
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createErrorBlock(`Webhook test failed: ${result.error}`, ['Check the URL and try again']),
        });
      }
      return;
    }

    // Default: show alerts info
    dispatch({
      type: 'APPEND_OUTPUT',
      block: createTextBlock(
        'Alerts System\n' +
        String.fromCharCode(0x2500).repeat(40) + '\n\n' +
        'The alert system monitors for:\n' +
        '  - Price drops (>5%)\n' +
        '  - Price spikes (>8%)\n' +
        '  - Upcoming earnings (3 days)\n' +
        '  - Watchlist events\n\n' +
        'Webhook Commands:\n' +
        '  alert webhook add <url> [name]  Add webhook\n' +
        '  alert webhook list              List webhooks\n' +
        '  alert webhook remove <id>       Remove webhook\n' +
        '  alert webhook test <id>         Test webhook',
        'info'
      ),
    });
    return;
  }

  // Preferences command
  if (cmd === 'preferences' || cmd === 'prefs') {
    const subCmd = parts[1]?.toLowerCase();
    const resetKey = parts[2]?.toLowerCase();

    if (subCmd === 'reset') {
      if (resetKey) {
        // Reset specific preference
        const prefs = getAllPreferences();
        const exists = prefs.find(p => p.key.toLowerCase() === resetKey || p.key === resetKey);
        if (exists) {
          deletePreference(exists.key);
          dispatch({
            type: 'APPEND_OUTPUT',
            block: createComponentBlock(
              <PreferencesView preferences={[]} mode="reset-key" resetKey={exists.key} resetCount={1} />
            ),
          });
        } else {
          dispatch({
            type: 'APPEND_OUTPUT',
            block: createErrorBlock(`Preference "${resetKey}" not found`, ['Run "preferences" to see available preferences']),
          });
        }
      } else {
        // Reset all preferences
        const count = clearAllPreferences();
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createComponentBlock(
            <PreferencesView preferences={[]} mode="reset" resetCount={count} />
          ),
        });
      }
    } else {
      // View all preferences
      const preferences = getAllPreferences();
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createComponentBlock(<PreferencesView preferences={preferences} />),
      });
    }
    return;
  }

  // Recall command
  if (cmd === 'recall') {
    const subCmd = parts[1]?.toLowerCase();

    if (subCmd === 'search' && parts.length > 2) {
      // Search messages
      const query = parts.slice(2).join(' ');
      const messages = searchMessages(query);
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createComponentBlock(
          <RecallView mode="search" messages={messages} searchQuery={query} />
        ),
      });
    } else if (subCmd === 'symbols') {
      // Show tracked symbols
      const symbols = getAllTrackedSymbols();
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createComponentBlock(<RecallView mode="symbols" symbols={symbols} />),
      });
    } else if (subCmd === 'sessions') {
      // Show session history
      const sessions = getAllSessions();
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createComponentBlock(<RecallView mode="sessions" sessions={sessions} />),
      });
    } else {
      // Default: show recent messages
      const messages = getRecentMessages(20);
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createComponentBlock(<RecallView mode="messages" messages={messages} />),
      });
    }
    return;
  }

  // Export command
  if (cmd === 'export') {
    const target = parts[1]?.toLowerCase();

    if (!target) {
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createTextBlock(
          'Export Data\n' +
          String.fromCharCode(0x2500).repeat(40) + '\n\n' +
          'Usage:\n' +
          '  export watchlist        Export watchlist to CSV\n' +
          '  export portfolio        Export portfolio to CSV\n' +
          '  export preferences      Export preferences to JSON\n' +
          '  export history [N]      Export last N commands to CSV (default: 100)\n\n' +
          'Files are saved to the current directory.',
          'info'
        ),
      });
      return;
    }

    let result;
    switch (target) {
      case 'watchlist':
      case 'w':
        result = exportWatchlistCSV();
        break;
      case 'portfolio':
      case 'p':
        result = exportPortfolioCSV();
        break;
      case 'preferences':
      case 'prefs':
        result = exportPreferencesJSON();
        break;
      case 'history':
      case 'hist': {
        const count = parseCount(parts[2], 100);
        if (count === null) {
          show(createErrorBlock(`Can't export "${parts[2]}" commands`, [COUNT_HELP]));
          return;
        }
        result = exportHistoryCSV(count);
        break;
      }
      default:
        dispatch({
          type: 'APPEND_OUTPUT',
          block: createErrorBlock(
            `Unknown export target: ${target}`,
            ['Valid targets: watchlist, portfolio, preferences, history']
          ),
        });
        return;
    }

    if (result.success) {
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createTextBlock(
          `Export Successful\n` +
          String.fromCharCode(0x2500).repeat(40) + '\n\n' +
          `File: ${result.filePath}\n` +
          `Records: ${result.recordCount}`,
          'success'
        ),
      });
    } else {
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createErrorBlock(result.error || 'Export failed', []),
      });
    }
    return;
  }

  // Live mode command
  if (cmd === 'live') {
    // Get symbols from command or default to watchlist
    let symbols = [...new Set(splitList(parts.slice(1).join(' ')).map(toSymbol))];

    if (symbols.length === 0) {
      // Use watchlist symbols (getWatchlist returns string[])
      symbols = getWatchlist();
    }

    if (symbols.length === 0) {
      dispatch({
        type: 'APPEND_OUTPUT',
        block: createTextBlock(
          'Live Mode\n' +
          '─'.repeat(40) + '\n\n' +
          'No symbols specified and watchlist is empty.\n\n' +
          'Usage:\n' +
          '  live              Live mode for watchlist symbols\n' +
          '  live AAPL NVDA    Live mode for specific symbols\n\n' +
          'Add symbols to your watchlist first: add AAPL',
          'warning'
        ),
      });
      return;
    }

    // Track as refreshable command
    lastRefreshableCommand = originalCommand;

    dispatch({ type: 'SET_LIVE', symbols });
    return;
  }

  // Stats command (debug screen)
  if (cmd === 'stats' || cmd === '::debug' || cmd === '::stats') {
    dispatch({
      type: 'APPEND_OUTPUT',
      block: createComponentBlock(<StatsView />),
    });
    return;
  }

  // A symbol on its own opens the stock. Lowercase words may be a typo or a greeting, so only familiar ones count.
  if (parts.length === 1 && isSymbol(originalCommand) && !KNOWN_COMMANDS.includes(cmd)) {
    const symbol = toSymbol(originalCommand);
    const isTypedAsTicker = originalCommand === originalCommand.toUpperCase() || /[.=^\d]/.test(originalCommand);
    if (isFamiliarSymbol(symbol) || (isTypedAsTicker && await getQuote(symbol).catch(() => null))) {
      await routeCommand(`s ${symbol}`, dispatch, signal);
      return;
    }
  }

  // Check if this looks like natural language before suggesting commands
  // This prevents "why is tech up?" from being treated as a typo of "why" command
  if (!isNaturalLanguageInput(originalCommand)) {
    const company = await findCompanyInLine(originalCommand);
    if (company) {
      show(company);
      return;
    }

    // A real command that got this far is missing something
    const usage = usageFor(cmd);
    if (usage.length > 0) {
      show(createErrorBlock(`Can't run "${originalCommand}"`, usage.map(line => `Usage: ${line}`)));
      return;
    }

    // Check for similar commands before falling back to AI
    const suggestions = findSimilarCommands(cmd, KNOWN_COMMANDS, 2);
    if (suggestions.length > 0) {
      const stockHint = parts.length === 1 && isSymbol(cmd) ? `For the stock, type: s ${toSymbol(cmd)}\n` : '';
      show(createTextBlock(
        `Unknown command "${cmd}". Did you mean: ${suggestions.join(', ')}?\n` +
        stockHint +
        (isAIAvailable() ? 'Or type your question in natural language for AI assistance.' : 'Type help to see every command.'),
        'warning'
      ));
      return;
    }
  }

  await askAI(originalCommand, dispatch, signal);
}

async function saveHolding({ symbol, shares, price }: NewHolding, signal: AbortSignal): Promise<OutputBlock> {
  let quote;
  try {
    quote = await getQuote(symbol);
  } catch (error) {
    return createFailureBlock(`Could not check ${symbol}, so it was not saved`, error);
  }
  signal.throwIfAborted();
  if (!quote) {
    return createErrorBlock(`Symbol not found: ${symbol}`, ['Use the ticker symbol, like NFLX for Netflix. It was not saved.']);
  }

  addHolding(symbol, shares, price);
  return createTextBlock(
    `Added ${formatShares(shares)} ${symbol} at ${formatMoney(price, quote.currency)} to your portfolio. Type p to see it.`,
    'success'
  );
}

function recordSale({ symbol, shares, hasPrice }: Sale): OutputBlock {
  if (!sellShares(symbol, shares)) {
    const owned = sharesOwned(symbol);
    return createErrorBlock(
      owned > 0 ? `You have ${formatShares(owned)} ${symbol} in your portfolio, so nothing changed` : `${symbol} is not in your portfolio`,
      ['Type p to see what you own']
    );
  }
  const priceNote = hasPrice ? ' The sale price is not kept.' : '';
  return createTextBlock(
    `Took ${formatShares(shares)} ${symbol} out of your portfolio, ${formatShares(sharesOwned(symbol))} left.${priceNote}`,
    'success'
  );
}

function removeHoldings(symbols: string[]): OutputBlock {
  const removed = symbols.flatMap(removeHoldingsOf);
  const missing = symbols.filter(symbol => !removed.some(holding => holding.symbol === symbol));
  const lines = [
    ...removed.map(({ symbol, shares, costBasis }) =>
      `Removed ${formatShares(shares)} ${symbol} from your portfolio. To put it back: add ${shares} ${symbol} at ${costBasis}`),
    ...(missing.length > 0 ? [`Not in your portfolio: ${missing.join(', ')}`] : []),
  ];
  return createTextBlock(lines.join('\n'), removed.length > 0 ? 'success' : 'warning');
}

/** "5" or "$150", which nobody types for a watchlist */
const isNumber = (word: string): boolean => /^\$?[\d.,]+$/.test(word);

const formatShares = (shares: number): string => shares.toLocaleString('en-US', { maximumFractionDigits: 8 });

async function askAI(question: string, dispatch: Dispatch, signal: AbortSignal): Promise<void> {
  const onChange = (change: string): void =>
    dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(`Saved: ${change}`, 'success') });
  let response;
  try {
    response = await chat(question, { signal, onChange });
  } catch (error) {
    if (isAIAvailable() || !(error instanceof AIProviderError)) throw error;
    const freeCommands = freeCommandsFor(findSymbols(question)).join(', ');
    dispatch({
      type: 'APPEND_OUTPUT',
      block: await findCompanyInLine(question)
        ?? createErrorBlock(error.message, [`Without AI, try: ${freeCommands}`], ['setup']),
    });
    return;
  }
  dispatch({ type: 'APPEND_OUTPUT', block: createComponentBlock(<AnswerText text={response.message} />) });
  dispatch({ type: 'APPEND_OUTPUT', block: createTextBlock(response.activity, 'info') });

  // Show AI learning transparency - what preferences were learned
  if (response.learnedPreferences && response.learnedPreferences.length > 0) {
    const learned = response.learnedPreferences
      .map(p => {
        const key = p.key.replace(/_/g, ' ');
        const action = p.action === 'new' ? '+' : p.action === 'updated' ? '~' : '^';
        return `${action}${key}=${p.value}`;
      })
      .join(', ');
    dispatch({
      type: 'APPEND_OUTPUT',
      block: createTextBlock(`[Learned: ${learned}]`, 'info'),
    });
  }
}

export function App(props: AppProps): React.ReactElement {
  return (
    <AppProvider>
      <AppInner {...props} />
    </AppProvider>
  );
}

export default App;
