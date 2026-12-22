import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import React from 'react';
import { render } from 'ink-testing-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chat } from '../ai/agent.js';
import { getHistory } from '../db/history.js';
import { closeDb } from '../db/index.js';
import { getHoldings } from '../db/portfolio.js';
import { getWatchlist } from '../db/watchlist.js';
import { AIProviderError } from '../ai/errors.js';
import { findUnknownSymbols, getCompanyProfile, getNewsFeed, getQuote, searchSymbol } from '../services/market.js';
import { getRecentFilings, SEC_OUTAGE } from '../services/sec.js';
import { getFinancialStatements } from '../services/financials.js';
import { getHistoricalAnalysis } from '../services/history.js';
import { getOptionsChain, getOptionsOverview } from '../services/options.js';
import { App } from './App.js';

const KNOWN = ['AAPL', 'MSFT', 'GOOGL', 'BRK-B', '7203.T'];

vi.mock('../ai/agent.js', () => ({ chat: vi.fn() }));
vi.mock('../ai/client.js', async importOriginal => ({
  ...await importOriginal<typeof import('../ai/client.js')>(),
  isAIAvailable: vi.fn(() => false),
}));
vi.mock('../services/financials.js', () => ({ getFinancialStatements: vi.fn(async () => null) }));
vi.mock('../services/history.js', () => ({ getHistoricalAnalysis: vi.fn(async () => null) }));
vi.mock('../services/options.js', () => ({ getOptionsChain: vi.fn(async () => null), getOptionsOverview: vi.fn(async () => null) }));
vi.mock('../services/market.js', async importOriginal => ({
  ...await importOriginal<typeof import('../services/market.js')>(),
  findUnknownSymbols: vi.fn(),
  getCompanyProfile: vi.fn(),
  getNewsFeed: vi.fn(async () => []),
  getQuote: vi.fn(),
  searchSymbol: vi.fn(),
}));
vi.mock('../services/sec.js', async importOriginal => ({
  ...await importOriginal<typeof import('../services/sec.js')>(),
  getCompanyInfo: vi.fn(async () => null),
  getRecentFilings: vi.fn(),
}));
vi.mock('../services/screener.js', async importOriginal => ({
  ...await importOriginal<typeof import('../services/screener.js')>(),
  getRelatedStocks: vi.fn(async () => []),
}));
vi.mock('../views/market/LiveMode.js', async () => {
  const { Text } = await import('ink');
  return { LiveModeView: ({ symbols }: { symbols: string[] }) => <Text>LIVE {symbols.join(' ')}</Text> };
});

const wait = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 20));

let app: ReturnType<typeof render>;

beforeEach(async () => {
  vi.stubEnv('HOME', mkdtempSync(join(tmpdir(), 'devfolio-home-')));
  vi.mocked(findUnknownSymbols).mockImplementation(async symbols => symbols.filter(symbol => !KNOWN.includes(symbol)));
  vi.mocked(getQuote).mockImplementation(async symbol =>
    KNOWN.includes(symbol) ? { symbol, price: 1, change: 0, changePercent: 0, volume: 0 } : null);
  vi.mocked(searchSymbol).mockResolvedValue([]);
  vi.mocked(getNewsFeed).mockClear();
  vi.mocked(getCompanyProfile).mockReset().mockResolvedValue(null);
  vi.mocked(chat).mockReset().mockResolvedValue({ message: 'An answer', toolResults: [], activity: 'Looked up: nothing. Changed: nothing', learnedPreferences: [] });
  app = render(<App version="0" onSetup={() => {}} />);
  await wait();
});

afterEach(() => {
  app.unmount();
  closeDb();
  vi.unstubAllEnvs();
});

/** Run a command and return everything printed since then */
async function run(command: string): Promise<string> {
  const start = app.frames.length;
  app.stdin.write(command);
  await wait();
  app.stdin.write('\r');
  await wait();
  await wait();
  return app.frames.slice(start).join('\n');
}

describe('holdings and watchlist', () => {
  it('saves a holding and leaves the watchlist alone', async () => {
    expect(await run('add 5 shares of MSFT at $420')).toContain('Added 5 MSFT at $420.00 to your portfolio');
    expect(getHoldings()).toMatchObject([{ symbol: 'MSFT', shares: 5, costBasis: 420 }]);
    expect(getWatchlist()).toEqual([]);

    expect(await run('rm MSFT')).toContain('rm MSFT from portfolio');
    expect(await run('rm MSFT from my portfolio')).toContain('Removed 5 MSFT from your portfolio');
    expect(getHoldings()).toEqual([]);
  });

  it('does not save a holding that has no such symbol or could not be checked', async () => {
    expect(await run('add 5 shares of MSFTT at $420')).toContain('Symbol not found: MSFTT');
    vi.mocked(getQuote).mockRejectedValueOnce(new Error('offline'));
    expect(await run('add 5 MSFT at 420')).toContain('it was not saved');
    expect(getHoldings()).toEqual([]);
  });

  it('takes sold shares from the oldest purchase, and never more than there are', async () => {
    await run('add 5 MSFT at 100, 5 MSFT at 200');
    await run('add MSFT');
    expect(await run('sold 11 MSFT')).toContain('You have 10 MSFT in your portfolio, so nothing changed');
    expect(await run('rm 7 MSFT')).toContain('3 left');
    expect(getHoldings()).toMatchObject([{ shares: 3, costBasis: 200 }]);
    expect(getWatchlist()).toEqual(['MSFT']);
  });

  it('changes nothing when numbers and symbols are mixed up', async () => {
    await run('add AAPL');
    expect(await run('add AAPL 5 at 150')).toContain('Nothing was added');
    expect(await run('rm AAPL 5')).toContain('Nothing was removed');
    expect(getWatchlist()).toEqual(['AAPL']);
  });

  it('adds every symbol of a list', async () => {
    await run('add AAPL msft, GOOGL');
    expect(getWatchlist().sort()).toEqual(['AAPL', 'GOOGL', 'MSFT']);
  });

  it('adds real symbols during an outage, but not just any text', async () => {
    vi.mocked(findUnknownSymbols).mockRejectedValueOnce(new Error('offline'));
    const output = await run('add AAPL NOT/REAL');
    expect(output).toContain('Added AAPL');
    expect(output).toContain('No symbol NOT/REAL');
    expect(getWatchlist()).toEqual(['AAPL']);
  });
});

describe('company names', () => {
  it('suggests the symbol in every command that takes one, and picks nothing', async () => {
    vi.mocked(getRecentFilings).mockResolvedValue([]);
    vi.mocked(searchSymbol).mockResolvedValue([{ symbol: 'TSLA', name: 'Tesla, Inc.' }]);

    for (const command of ['s', 'fin', 'hist', 'filings', 'add', 'options', 'chain']) {
      const output = await run(`${command} tesla`);
      expect(output, command).toContain('No symbol TESLA. Did you mean TSLA (Tesla, Inc.)?');
      expect(output, command).toContain(`${command} TSLA`);
    }
    expect(getWatchlist()).toEqual([]);
    expect(getCompanyProfile).not.toHaveBeenCalledWith('TSLA', undefined);
    expect([getFinancialStatements, getHistoricalAnalysis, getOptionsOverview, getOptionsChain].map(lookup => vi.mocked(lookup).mock.calls.length)).toEqual([1, 1, 1, 1]);
  });

  it('handles names that are too long for a symbol or have two words', async () => {
    vi.mocked(searchSymbol).mockResolvedValue([{ symbol: 'GOOG', name: 'Alphabet Inc.' }]);
    expect(await run('s google')).toContain('Did you mean GOOG');
    expect(await run('s home depot')).toContain('No symbol HOME DEPOT');
  });

  it('says what to use when the search finds nothing', async () => {
    expect(await run('s google')).toContain('Use the ticker symbol, like NFLX for Netflix');
    expect(await run('options zzzzq')).toContain('No symbol ZZZZQ');
  });

  it('does not call a real symbol unknown when it only lacks data', async () => {
    expect(await run('options brk.b')).toContain('BRK-B has no options');
    vi.mocked(findUnknownSymbols).mockRejectedValueOnce(new Error('offline'));
    expect(await run('options zzzzq')).toContain('ZZZZQ has no options');
  });
});

describe('without AI', () => {
  beforeEach(() => {
    vi.mocked(chat).mockRejectedValue(new AIProviderError('AI features need a key'));
  });

  it('offers free commands for the symbols in a question', async () => {
    const output = await run('what is nvda doing today?');
    expect(output).toContain('AI features need a key');
    expect(output).toContain('Without AI, try: s NVDA, news NVDA, brief');
    expect(await run('is the market going up')).toContain('Without AI, try: brief');
  });

  it('does not invite questions', () => {
    expect(app.lastFrame()).not.toContain('ask anything...');
  });
});

describe('news', () => {
  it('names only the symbols it covers', async () => {
    const output = await run('news AAPL MSFT NVDA TSLA AMZN META GOOGL AAPL');
    expect(output).toContain('News: AAPL, MSFT, NVDA, TSLA, AMZN ');
    expect(output).toContain('Covers 5 of 7 symbols. For more, type: news META GOOGL');
  });

  it("covers the user's own stocks", async () => {
    expect(await run('news watchlist')).toContain('Your watchlist is empty');
    expect(await run('news portfolio')).toContain('Your portfolio is empty');
    expect(getNewsFeed).not.toHaveBeenCalled();

    await run('add AAPL');
    await run('add 5 MSFT at 420');
    await run('news watchlist');
    await run('news portfolio');
    expect(vi.mocked(getNewsFeed).mock.calls).toEqual([[['AAPL']], [['MSFT']]]);
  });
});

it('says plainly that an alert at a chosen price is not possible', async () => {
  const output = await run('alert NVDA below 120');
  expect(output).toContain("can't alert you at a price you choose, so nothing was set");
  expect(output).toContain('add NVDA');
  expect(await run('alerts')).toContain('Webhook Commands');
});

describe('what a line means', () => {
  it('sends sentences to the AI, which can be cancelled', async () => {
    let signal: AbortSignal | undefined;
    vi.mocked(chat).mockImplementationOnce((_question, options) => {
      signal = options?.signal;
      return new Promise(() => {});
    });
    await run('Add Netflix to my watchlist');
    expect(vi.mocked(chat).mock.lastCall?.[0]).toBe('Add Netflix to my watchlist');

    app.stdin.write('\u0003');
    await wait();
    expect(signal?.aborted).toBe(true);
  });

  it('opens a stock for a symbol on its own', async () => {
    await run('aapl');
    expect(getCompanyProfile).toHaveBeenCalledWith('AAPL', undefined);
    await run('7203.T');
    expect(getCompanyProfile).toHaveBeenCalledWith('7203.T', undefined);
    expect(chat).not.toHaveBeenCalled();
  });

  it('states the limits and refuses bad settings', async () => {
    expect(await run('cs AAPL MSFT NVDA GOOGL AMZN')).toContain('2 to 4 different stocks');
    expect(await run('compare VTI VOO SPY QQQ')).toContain('2 to 3 different funds');
    expect(await run('pulse set foo 3')).toContain('mover');
    expect(await run('history -1')).toContain('whole number from 1 to 1000');
    expect(chat).not.toHaveBeenCalled();
  });

  it('never shows, saves or sends an API key', async () => {
    const key = `sk-ant-${'x1'.repeat(12)}`;
    expect(await run(key)).toContain('looks like an API key');
    expect(app.lastFrame()).not.toContain(key);
    expect(getHistory()).toEqual([]);
    expect(chat).not.toHaveBeenCalled();
  });
});

it('shows help that fits a small window, and every command on request', async () => {
  expect(await run('tutorial')).toContain('Everyday commands');
  const help = await run('help');
  expect(help).toContain('add 10 AAPL at 150');
  expect(help).toContain('help all');
  expect(help).not.toContain('recall search');
  expect(await run('help all')).toContain('recall search');
});

it('never calls an SEC outage a company without filings', async () => {
  vi.mocked(getRecentFilings).mockRejectedValue(new Error(SEC_OUTAGE));
  expect(await run('filings AAPL')).toContain("SEC filings aren't available right now");
  expect(await run('filings AAPL cache')).toContain("SEC filings aren't available right now");

  vi.mocked(getRecentFilings).mockResolvedValue([]);
  expect(await run('filings AAPL cache')).toContain('No filings could be cached');
});

it('shows the first command typed in live mode', async () => {
  await run('pulse config');
  expect(await run('live brk.b')).toContain('LIVE BRK-B');
  expect(await run('groups')).toContain('No saved groups yet');
  expect(app.lastFrame()).not.toContain('LIVE');
});
