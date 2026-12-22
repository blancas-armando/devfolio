import React from 'react';
import { Text } from 'ink';
import { render } from 'ink-testing-library';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isEvenBox, renderAt } from '../../test/renderAt.js';
import { CommandInput } from './CommandInput.js';
import { InputBox } from './InputBox.js';
import { getCompletions } from './completions.js';

vi.mock('../../db/history.js', () => ({ getHistory: () => [{ command: 's NVDA' }, { command: 'news' }] }));
vi.mock('../../db/watchlist.js', () => ({ getWatchlist: () => ['PLTR', 'AAPL'] }));

const UP = '\u001B[A';
const LEFT = '\u001B[D';
const ESCAPE = '\u001B';
const CTRL_L = '\f';
const CTRL_R = '\u0012';
const BACKSPACE = '\u007F';

const onSubmit = vi.fn();
beforeEach(() => onSubmit.mockClear());

/** Press the keys one after another, then Enter, and return what was sent and the last screen before that */
async function type(...keys: string[]): Promise<{ sent: string | undefined; screen: string }> {
  const { stdin, lastFrame, unmount } = render(<CommandInput onSubmit={onSubmit} />);
  const settle = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 5));
  await settle();
  for (const key of keys) {
    stdin.write(key);
    await settle();
  }
  const screen = lastFrame() ?? '';
  stdin.write('\r');
  await settle();
  unmount();
  return { sent: onSubmit.mock.lastCall?.[0], screen };
}

describe('typing', () => {
  it('continues at the end after Up, Tab, Ctrl+L and Ctrl+R', async () => {
    expect((await type(UP, ' ', '1', 'y')).sent).toBe('s NVDA 1y');
    expect((await type(UP, UP, ' ', 'V')).sent).toBe('news V');
    expect((await type('s', ' ', 'n', '\t', ' ', '1', 'y')).sent).toBe('s NVDA 1y');
    expect((await type('n', CTRL_L, 'e', CTRL_R, 'w', 's')).sent).toBe('news');
  });

  it('shows no suggestions for a Ctrl shortcut', async () => {
    const { screen } = await type(CTRL_L, CTRL_R);
    expect(screen).not.toMatch(/live|recall/);
    expect(screen).toContain('Type command or ask anything...');
  });

  it('edits in the middle of the line', async () => {
    expect((await type('n', 'w', 's', LEFT, LEFT, 'e')).sent).toBe('news');
    expect((await type('h', 'i', '\u{1F600}', BACKSPACE, '!')).sent).toBe('hi!');
  });

  it('sees every key when several arrive at once', () => {
    const { stdin, unmount } = render(<CommandInput onSubmit={onSubmit} />);
    return new Promise<void>(resolve => setTimeout(() => {
      for (const key of ['n', 'e', 'w', 's', '\r']) stdin.write(key);
      expect(onSubmit).toHaveBeenCalledWith('news');
      unmount();
      resolve();
    }, 5));
  });

  it('keeps pasted lines on one visible line', async () => {
    const { sent, screen } = await type('add AAPL\r\nMSFT\n');
    expect(screen).toContain('> add AAPL MSFT');
    expect(sent).toBe('add AAPL MSFT');
  });

  it('comes back to the unfinished line', async () => {
    expect((await type('x', ESCAPE, UP, '\u001B[B', 'y')).sent).toBe('xy');
  });
});

it('follows the width of the window', async () => {
  const { lastFrame, resize } = renderAt(100, <InputBox width="terminal"><Text>AAPL</Text></InputBox>);
  await new Promise(resolve => setTimeout(resolve, 5));
  resize(50);
  await new Promise(resolve => setTimeout(resolve, 5));
  expect(lastFrame().trim().split('\n')[0]).toHaveLength(50);
  expect(isEvenBox(lastFrame())).toBe(true);
});

describe('getCompletions', () => {
  it('offers the next symbol and keeps what was typed', () => {
    expect(getCompletions('s ', ['PLTR'])).toEqual(expect.arrayContaining(['s PLTR', 's AAPL']));
    expect(getCompletions('cs aapl ms', [])).toEqual(['cs aapl MSFT']);
    expect(getCompletions('cs AAPL ', [])).not.toContain('cs AAPL AAPL');
    expect(getCompletions('cs AAPL ', [])).toContain('cs AAPL MSFT');
    expect(getCompletions('rm ', ['PLTR', 'BRK-B'])).toEqual(['rm PLTR', 'rm BRK-B']);
    expect(getCompletions('screen g', [])).toEqual(['screen gainers', 'screen growth']);
    expect(getCompletions('s AAPL ', [])).toEqual([]);
    expect(getCompletions('bri', [])).toEqual(['brief']);
  });
});
