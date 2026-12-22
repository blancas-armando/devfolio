import { describe, expect, it } from 'vitest';
import {
  isSymbol, parseCompareCommand, parseFinancialsCommand, parseStockCommand, parseStockCompareCommand, splitList, toSymbol,
} from '../cli/commands.js';
import {
  containsApiKey, freeCommandsFor, isPriceAlert, isSentence, parseCount, parseHoldingRemoval, parseNewHoldings, parseSale, parsePulseSetting, withoutWatchlistPhrase,
} from './parse.js';

describe('symbols', () => {
  it('accepts share classes, foreign and numeric symbols, but not numbers or names', () => {
    for (const symbol of ['AAPL', 'brk.b', 'BRK-B', '7203.T', '0700.HK', 'NOVO-B.CO', 'BTC-USD', '^GSPC', 'ES=F']) {
      expect(isSymbol(symbol), symbol).toBe(true);
    }
    for (const word of ['5', '420', '$420', 'Netflix', 'watchlist', 'risk:', "Tesla's", '']) {
      expect(isSymbol(word), word).toBe(false);
    }
    expect(['brk.b', '0700.hk', '7203.t'].map(toSymbol)).toEqual(['BRK-B', '0700.HK', '7203.T']);
  });

  it('reads them in every command', () => {
    expect(splitList('AAPL msft, GOOGL and nvda')).toEqual(['AAPL', 'msft', 'GOOGL', 'nvda']);
    expect(parseStockCommand('s 7203.T 1y')).toEqual({ symbol: '7203.T', timeframe: '1y' });
    expect(parseFinancialsCommand('fin 0700.HK income q')).toEqual({ symbol: '0700.HK', type: 'income', period: 'quarterly' });
    expect(parseStockCompareCommand('cs AAPL, msft vs brk.b AAPL')).toEqual(['AAPL', 'MSFT', 'BRK-B']);
    expect(parseCompareCommand('compare VTI VOO SPY QQQ')).toHaveLength(4);
    expect(parseStockCompareCommand('cs AAPL')).toBeNull();
  });
});

describe('isSentence', () => {
  it('spots plain language that starts with a command word', () => {
    for (const input of [
      'Add Netflix to my watchlist',
      'news about Tesla',
      'crypto outlook for next year',
      'portfolio risk: am I too concentrated?',
      'why is tech up',
      'report on Tesla',
      'exit strategy for AAPL',
      'add some tech stocks',
      'compare Apple and Microsoft',
    ]) {
      expect(isSentence(input), input).toBe(true);
    }
  });

  it('leaves commands alone', () => {
    for (const input of [
      'add AAPL msft, GOOGL', 'add AAPL GOOGLE', 'cs AAPL MSFT NVDA GOOGL AMZN', 'live aapl nvda', 's AAPL 1y', 's MSTFFF',
      'fin AAPL cashflow quarterly', 'chain AAPL 2027-01-15', 'news TSLA', 'brief', 'pulse config vix 25',
      'filings AAPL search risk of a recall', 'recall search what is my risk', 'alert webhook add https://example.com My hook',
      'export history 50', 'group load my tech', 'prefs reset risk_level', 'news AAPL MSFT',
    ]) {
      expect(isSentence(input), input).toBe(false);
    }
  });
});

it('runs every form of fin and hist instead of asking the AI', () => {
  for (const type of ['', ' income', ' is', ' balance', ' bs', ' cashflow', ' cf']) {
    for (const period of ['', ' q', ' quarterly']) {
      const input = `fin AAPL${type}${period}`;
      expect(parseFinancialsCommand(input), input).not.toBeNull();
      expect(isSentence(input), input).toBe(false);
    }
  }
  expect(isSentence('hist AAPL quarterly')).toBe(false);
});

it('knows a wish for a price alert from the alert commands', () => {
  for (const input of ['alert NVDA below 120', 'alerts NVDA', 'alert me when NVDA drops']) expect(isPriceAlert(input), input).toBe(true);
  for (const input of ['alerts', 'alert webhook', 'alert webhook add https://example.com', 'alert list']) expect(isPriceAlert(input), input).toBe(false);
});

it('offers free commands about the symbols in a question', () => {
  expect(freeCommandsFor(['NVDA'])).toEqual(['s NVDA', 'news NVDA', 'brief']);
  expect(freeCommandsFor(['NVDA', 'AMD'])[0]).toBe('cs NVDA AMD');
  expect(freeCommandsFor([])).toContain('brief');
});

describe('watchlist phrases', () => {
  const isKnown = (symbol: string): boolean => symbol === 'NVDA';

  it('needs no AI for symbols, and leaves names to it', () => {
    expect(withoutWatchlistPhrase('add NVDA, BRK.B to my watchlist', isKnown)).toBe('add NVDA, BRK.B');
    expect(withoutWatchlistPhrase('remove nvda from watchlist', isKnown)).toBe('remove nvda');
    expect(withoutWatchlistPhrase('add ford to my watchlist', isKnown)).toBe('add ford to my watchlist');
  });
});

describe('holdings', () => {
  it('reads shares, symbol and price', () => {
    const msft = { symbol: 'MSFT', shares: 5, price: 420 };
    const aapl = { symbol: 'AAPL', shares: 10, price: 150 };
    expect(parseNewHoldings('add 5 shares of MSFT at $420')).toEqual([msft]);
    expect(parseNewHoldings('add 5 shares of msft to my portfolio at $420.')).toEqual([msft]);
    expect(parseNewHoldings('add 10 AAPL at 150')).toEqual([aapl]);
    expect(parseNewHoldings('I bought 10 AAPL @150 each')).toEqual([aapl]);
    expect(parseNewHoldings('Bought 10 AAPL at $150 to my portfolio')).toEqual([aapl]);
    expect(parseNewHoldings('bought 1,000.5 brk.b at $1,234.50 per share')).toEqual([{ symbol: 'BRK-B', shares: 1000.5, price: 1234.5 }]);
  });

  it('explains what is missing or wrong', () => {
    for (const input of [
      'add 5 shares of MSFT', 'add 0 AAPL at 150', 'add -5 AAPL at 150', 'add 5 AAPL at 0', 'add 5 AAPL at -3', 'add 1,5 AAPL at 150',
      `add ${'9'.repeat(400)} AAPL at 150`, 'add 5 AAPL at market', 'add . AAPL at 150',
    ]) {
      expect(parseNewHoldings(input), input).toHaveProperty('problem');
    }
  });

  it('leaves everything else alone', () => {
    for (const input of ['add AAPL', 'add 7203.T 0700.HK', 'add 5 more tech stocks to my watchlist', 'bought 10 shares of Apple yesterday, was that smart?']) {
      expect(parseNewHoldings(input), input).toBeNull();
    }
  });

  it('reads several purchases on one line, and none when one is wrong', () => {
    expect(parseNewHoldings('add 100 JPM at 200, 5 KO at 50 and 1,000 MSFT at $420')).toEqual([
      { symbol: 'JPM', shares: 100, price: 200 }, { symbol: 'KO', shares: 5, price: 50 }, { symbol: 'MSFT', shares: 1000, price: 420 },
    ]);
    expect(parseNewHoldings('add 100 JPM at 200, 5 KO')).toHaveProperty('problem');
  });

  it('reads sales, but not questions about selling', () => {
    const sale = { symbol: 'AAPL', shares: 5, hasPrice: false };
    for (const input of ['sold 5 AAPL', 'I sold 5 shares of aapl from my portfolio.', 'rm 5 AAPL', 'remove 5 shares of AAPL from my portfolio']) {
      expect(parseSale(input), input).toEqual(sale);
    }
    for (const input of ['sell 5 AAPL at $340', 'sold 5 AAPL @ 340 each']) {
      expect(parseSale(input), input).toEqual({ ...sale, hasPrice: true });
    }
    for (const input of ['sold AAPL', 'sold 0 AAPL', 'rm -5 AAPL']) expect(parseSale(input), input).toHaveProperty('problem');
    for (const input of ['rm AAPL', 'rm AAPL from portfolio', 'sell AAPL?', 'sold all my AAPL yesterday', 'should I sell 5 AAPL']) {
      expect(parseSale(input), input).toBeNull();
    }
  });

  it('reads which ones to remove', () => {
    expect(parseHoldingRemoval('rm MSFT, brk.b from my portfolio')).toEqual(['MSFT', 'BRK-B']);
    expect(parseHoldingRemoval('remove all of my AAPL from my portfolio')).toBeNull();
    expect(parseHoldingRemoval('rm MSFT')).toBeNull();
  });
});

describe('settings and numbers', () => {
  it('accepts only known pulse settings with a sensible value', () => {
    expect(parsePulseSetting('vix', '25')).toEqual({ updates: { vixThreshold: 25 } });
    expect(parsePulseSetting('drop', '1.5%')).toEqual({ updates: { indexDropThreshold: 1.5 } });
    for (const [name, value] of [['foo', '3'], ['constructor', '3'], ['vix', '-5'], ['vix', '5abc'], ['vix', '0'], ['drop', '500'], ['vix', undefined]] as const) {
      expect(parsePulseSetting(name, value), `${name} ${value}`).toHaveProperty('problem');
    }
  });

  it('refuses a count the database would misread', () => {
    expect(parseCount(undefined, 20)).toBe(20);
    expect(parseCount('50', 20)).toBe(50);
    for (const count of ['0', '-1', '1e21', '99999999999999999999', '2.5', 'abc']) expect(parseCount(count, 20), count).toBeNull();
  });
});

it('recognises an API key, but not normal text', () => {
  for (const prefix of ['sk-ant-', 'use gsk_', 'OPENAI_API_KEY=sk-proj-']) {
    const key = `${prefix}${'x1'.repeat(12)}`;
    expect(containsApiKey(key), key).toBe(true);
  }
  for (const text of ['s SK-B', 'risk-adjusted-returns-explained-simply', 'add AAPL']) expect(containsApiKey(text), text).toBe(false);
});
