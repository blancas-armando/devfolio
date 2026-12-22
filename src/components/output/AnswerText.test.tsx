/**
 * AI answers as the app prints them
 */

import React from 'react';
import { Box as InkBox, Static } from 'ink';
import { render } from 'ink-testing-library';
import { expect, it } from 'vitest';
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
