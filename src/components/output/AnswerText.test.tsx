/**
 * AI answers as the app prints them
 */

import React from 'react';
import { Box as InkBox, Static } from 'ink';
import { render } from 'ink-testing-library';
import { describe, expect, it } from 'vitest';
import { renderAt } from '../../test/renderAt.js';
import { AnswerText } from './AnswerText.js';

function print(text: string): string {
  const { lastFrame } = render(
    <Static items={[text]}>
      {(answer) => <InkBox key={answer} flexDirection="column"><AnswerText text={answer} /></InkBox>}
    </Static>
  );
  return (lastFrame() ?? '').replace(/\s+/g, ' ').trim();
}

it.each(['', '- '])('prints every word of a long answer (prefix "%s")', (prefix) => {
  for (let length = 10; length < 200; length++) {
    const words = Array.from({ length }, (_, i) => 'internationalization'.slice(0, 1 + (i * 7) % 20)).join(' ');
    expect(print(prefix + words).replace('\u2022 ', '')).toBe(words);
  }
}, 30_000); // Many lengths, because only some of them lost their last line

it('removes codes a terminal would obey', () => {
  expect(print('Hi \u001b]0;owned\u0007there')).toBe('Hi ]0;ownedthere');
});

describe('tables', () => {
  const table = [
    'Returns:', '| Company | Ticker | 1-year return |', '|---|---:|---:|',
    '| **Anheuser-Busch InBev** | BUD | +18.85% |', '| PepsiCo | PEP | -5.33% |', 'KO leads.',
  ].join('\n');

  const linesAt = (columns: number): string[] =>
    renderAt(columns, <AnswerText text={table} />).lastFrame().split('\n').map(line => line.trimEnd());

  it('line up their columns, with numbers on the right', () => {
    expect(linesAt(80)).toEqual([
      '  Returns:',
      '  Company               Ticker  1-year return',
      '  ───────────────────────────────────────────',
      '  Anheuser-Busch InBev  BUD           +18.85%',
      '  PepsiCo               PEP            -5.33%',
      '  KO leads.',
    ]);
  });

  it('become a list when the window is too narrow', () => {
    expect(linesAt(40)).toContain('  \u2022 PepsiCo Ticker: PEP, 1-year return:');
    expect(Math.max(...linesAt(40).map(line => line.length))).toBeLessThanOrEqual(40);
  });
});
