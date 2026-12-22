/**
 * Asking questions on the user's ChatGPT plan, with a paid OpenAI key also set up
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeDb } from '../db/index.js';
import { getAllTrackedSymbols, getRecentMessages } from '../db/memory.js';
import { getAllPreferences } from '../db/preferences.js';
import { getWatchlist } from '../db/watchlist.js';
import { chat, startNewSession } from './agent.js';
import { isSignedIn, signOut, writeCredentials } from './chatgpt/credentials.js';
import { startFakeOpenAI, type FakeOpenAI } from './chatgpt/fakeOpenAI.js';
import { complete, getActiveModelLabel, getActiveProvider, isAIAvailable, resetAIClient, stream } from './client.js';

const RESPONSES_PATH = '/v1/responses';
const TOKEN_PATH = '/api/accounts/oauth/token';
const question = { messages: [{ role: 'user' as const, content: 'What is a stock?' }] };

// Stands in for a slow lookup, so tests can act while a tool runs
let duringNews = (): void => {};
vi.mock('../services/market.js', async (original) => ({
  ...(await original<typeof import('../services/market.js')>()),
  getNewsFeed: async () => {
    duringNews();
    return [];
  },
  findUnknownSymbols: async () => [],
}));

let openai: FakeOpenAI;

beforeEach(async () => {
  openai = await startFakeOpenAI();
  for (const name of ['GROQ_API_KEY', 'ANTHROPIC_API_KEY', 'OLLAMA_URL']) vi.stubEnv(name, undefined);
  vi.stubEnv('OPENAI_API_KEY', 'sk-paid');
  vi.stubEnv('DEVFOLIO_PROVIDER', 'chatgpt');
  openai.replies['/v1/chat/completions'] = { status: 200, body: { choices: [{ message: { content: 'Paid answer' } }] } };
  signInFor(3_600_000);
  resetAIClient();
  startNewSession();
});

afterEach(() => {
  expect(openai.requestsTo('/v1/chat/completions')).toHaveLength(0);
  duringNews = () => {};
  closeDb();
  openai.close();
});

function signInFor(milliseconds: number): void {
  writeCredentials({
    hostId: 'urn:uuid:1',
    clientId: 'oaiapp_1',
    session: { accessToken: 'access_0', refreshToken: 'refresh_0', expiresAt: Date.now() + milliseconds },
  });
}

function answer(text: string): void {
  openai.replies[RESPONSES_PATH] = {
    status: 200,
    events: [{ type: 'response.output_text.delta', delta: text }, { type: 'response.completed', response: {} }],
  };
}

function callTools(...calls: Array<[name: string, args: object]>): void {
  openai.replies[RESPONSES_PATH] = {
    status: 200,
    events: [
      ...calls.map(([name, args], i) => ({
        type: 'response.output_item.done',
        item: { type: 'function_call', call_id: `call_${i}`, name, arguments: JSON.stringify(args) },
      })),
      { type: 'response.completed', response: {} },
    ],
  };
}

describe('when the ChatGPT sign-in ends, the paid key stays unused', () => {
  async function expectToBeAskedToSignIn(): Promise<void> {
    await expect(complete(question)).rejects.toThrow('Type "setup" to sign in again');
    await expect(stream(question)[Symbol.asyncIterator]().next()).rejects.toThrow('Type "setup" to sign in again');
    await expect(chat('What is a stock?')).rejects.toThrow('Type "setup" to sign in again');
    expect(isAIAvailable()).toBe(false);
    expect(getActiveProvider()).toBeNull();
    expect(getActiveModelLabel()).toBe('ChatGPT signed out (type setup)');
  }

  it('after the session expired', async () => {
    signInFor(-1);
    openai.replies[TOKEN_PATH] = { status: 400, body: { error: 'invalid_grant' } };
    await expect(chat('What is a stock?')).rejects.toThrow('Type "setup" to sign in again');
    await expectToBeAskedToSignIn();
  });

  it('during a question', async () => {
    callTools(['get_news', {}]);
    duringNews = () => { openai.replies[RESPONSES_PATH] = { status: 401, body: { detail: 'Unauthorized' } }; };
    await expect(chat('Any news?')).rejects.toThrow('Type "setup" to sign in again');
    expect(openai.requestsTo(RESPONSES_PATH)).toHaveLength(2);
    expect(isSignedIn()).toBe(false);
    await expectToBeAskedToSignIn();
  });

  it('after signing out', async () => {
    await signOut();
    await expectToBeAskedToSignIn();
  });

  it('even if the setting is written "ChatGPT"', async () => {
    vi.stubEnv('DEVFOLIO_PROVIDER', 'ChatGPT');
    resetAIClient();
    await signOut();
    await expectToBeAskedToSignIn();
  });
});

it('looks things up again when one answer calls for another', async () => {
  let lookups = 0;
  callTools(['get_news', {}]);
  duringNews = () => { if (++lookups === 2) answer('Two lookups later.'); };

  expect((await chat('Any news?')).message).toBe('Two lookups later.');
  expect(openai.requestsTo(RESPONSES_PATH)).toHaveLength(3);
});

it('makes the AI answer when it keeps looking things up', async () => {
  callTools(['get_news', {}]);
  await chat('Any news?');
  expect(openai.requestsTo(RESPONSES_PATH)).toHaveLength(5);
  expect(openai.requestsTo(RESPONSES_PATH).at(-1)?.json.tool_choice).toBe('none');
});

it('reports a change even when the AI fails before answering', async () => {
  callTools(['add_to_watchlist', { symbols: ['AAPL'] }]);
  const onChange = vi.fn(() => { openai.replies[RESPONSES_PATH] = { status: 400, body: { error: {} } }; });

  await expect(chat('Add AAPL', { onChange })).rejects.toThrow();
  expect(onChange).toHaveBeenCalledExactlyOnceWith('added AAPL to your watchlist');
  expect(getWatchlist()).toEqual(['AAPL']);
});

it('reports that nothing happened, whatever the AI claims', async () => {
  answer('Portfolio updated: AAPL now 5 shares.');
  expect((await chat('I sold 5 AAPL')).activity).toBe('Looked up: nothing. Changed: nothing');
});

describe('memory', () => {
  it('sends the latest messages of the conversation, oldest first', async () => {
    for (let i = 1; i <= 7; i++) {
      answer(`Answer ${i}`);
      await chat(`Question ${i}`);
    }
    const sent = openai.requestsTo(RESPONSES_PATH).at(-1)?.json.input.map((m: { content: string }) => m.content);
    expect(sent).toHaveLength(11);
    expect(sent.slice(0, 2)).toEqual(['Question 2', 'Answer 2']);
    expect(sent.slice(-3)).toEqual(['Question 6', 'Answer 6', 'Question 7']);
  });

  it('strips terminal control codes from answers', async () => {
    answer('Hi\u001b]0;owned\u0007 there');
    expect((await chat('Hello')).message).toBe('Hi]0;owned there');
  });
});

describe('cancelling', () => {
  const cancelled = { name: 'AbortError' };

  function expectNothingRemembered(): void {
    expect(getRecentMessages()).toEqual([]);
    expect(getAllTrackedSymbols()).toEqual([]);
    expect(getAllPreferences()).toEqual([]);
  }

  it('while waiting for the AI runs no tool', async () => {
    callTools(['add_to_watchlist', { symbols: ['AAPL'] }]);
    const controller = new AbortController();
    const response = chat('I like crypto, add AAPL', { signal: controller.signal });
    controller.abort();
    await expect(response).rejects.toMatchObject(cancelled);
    expect(getWatchlist()).toEqual([]);
    expectNothingRemembered();
  });

  it('while one tool runs skips the next', async () => {
    callTools(['get_news', {}], ['add_to_watchlist', { symbols: ['AAPL'] }], ['add_holding', { symbol: 'AAPL', shares: 1, cost_basis: 1 }]);
    const controller = new AbortController();
    duringNews = () => controller.abort();
    await expect(chat('I like crypto, add AAPL', { signal: controller.signal })).rejects.toMatchObject(cancelled);
    expect(getWatchlist()).toEqual([]);
    expect(openai.requestsTo(RESPONSES_PATH)).toHaveLength(1);
    expectNothingRemembered();
  });

  it('changes the watchlist when nobody cancels', async () => {
    callTools(['get_news', {}], ['add_to_watchlist', { symbols: ['AAPL'] }]);
    duringNews = () => answer('Added AAPL.');
    await chat('I like crypto, add AAPL', { signal: new AbortController().signal });
    expect(getWatchlist()).toEqual(['AAPL']);
    expect(getRecentMessages()).toHaveLength(2);
    expect(getAllPreferences()).toMatchObject([{ key: 'crypto_interest', value: 'yes' }]);
  });
});
