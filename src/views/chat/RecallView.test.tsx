/**
 * What "recall" shows, from the database to the screen
 */

import React from 'react';
import { render } from 'ink-testing-library';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeDb, getDb } from '../../db/index.js';
import { addMessage, createSession, getAllTrackedSymbols, getRecentMessages, trackSymbol } from '../../db/memory.js';
import { PreferencesView } from '../settings/PreferencesView.js';
import { RecallView } from './RecallView.js';

beforeEach(() => vi.stubEnv('TZ', 'America/New_York'));

afterEach(() => {
  for (const table of ['chat_messages', 'conversation_symbols', 'chat_sessions']) getDb().exec(`DELETE FROM ${table}`);
  closeDb();
  vi.unstubAllEnvs();
});

it('shows questions before answers, without Markdown, with the right age', () => {
  const { id } = createSession();
  addMessage(id, 'user', 'How is Apple?');
  addMessage(id, 'assistant', '- **AAPL** is `up`\n- Calm');
  getDb().exec("UPDATE chat_messages SET created_at = datetime('now', '-3 hours')");

  const screen = render(<RecallView mode="messages" messages={getRecentMessages()} />).lastFrame() ?? '';
  expect(screen.indexOf('How is Apple?')).toBeLessThan(screen.indexOf('AAPL is up Calm'));
  expect(screen).toContain('3h ago');
  expect(screen).not.toContain('just now');
});

it('lists each symbol once and leaves out words like GDP saved earlier', () => {
  const { id } = createSession();
  for (const symbol of ['AAPL', 'GDP', 'U', 'NVDA', 'AAPL']) trackSymbol(id, symbol);
  expect(getAllTrackedSymbols().map(({ symbol }) => symbol)).toEqual(['AAPL', 'NVDA']);
});

it('names the preference that was reset', () => {
  const { lastFrame } = render(<PreferencesView preferences={[]} mode="reset-key" resetKey="crypto_interest" resetCount={1} />);
  expect(lastFrame()).toContain('Cleared "Crypto Interest" preference');
});
