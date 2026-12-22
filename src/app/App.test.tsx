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
import { findUnknownSymbols, getCompanyProfile, getQuote } from '../services/market.js';
import { getRecentFilings, SEC_OUTAGE } from '../services/sec.js';
import { App } from './App.js';

const KNOWN = ['AAPL', 'MSFT', 'GOOGL', 'BRK-B', '7203.T'];

vi.mock('../ai/agent.js', () => ({ chat: vi.fn() }));
vi.mock('../services/market.js', async importOriginal => ({
  ...await importOriginal<typeof import('../services/market.js')>(),
  findUnknownSymbols: vi.fn(),
  getCompanyProfile: vi.fn(),
  getQuote: vi.fn(),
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
    expect(output).toContain('Symbol not found: NOT/REAL');
    expect(getWatchlist()).toEqual(['AAPL']);
  });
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
