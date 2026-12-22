/**
 * WrappedText Component
 *
 * Text that wraps between words, with the **bold** and `code` marks AI answers use.
 * Ink's own wrapping leaves a stray space at the start of some lines.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { palette } from '../../design/tokens.js';
import { stripControlCodes } from '../../utils/html.js';

type Span = { text: string; style?: 'bold' | 'code' };

/** Split into words; a word can mix styles, like "**$341.73**." */
export function toWords(text: string): Span[][] {
  const words: Span[][] = [[]];

  for (const part of stripControlCodes(text).split(/(\*\*[^*]+\*\*|`[^`]+`)/)) {
    const style = /^\*\*.+\*\*$/.test(part) ? 'bold' : /^`.+`$/.test(part) ? 'code' : undefined;
    const plain = style === 'bold' ? part.slice(2, -2) : style === 'code' ? part.slice(1, -1) : part;

    plain.split(/\s+/).forEach((word, i) => {
      if (i > 0) words.push([]);
      if (word) words[words.length - 1].push({ text: word, style });
    });
  }

  return words.filter(word => word.length > 0);
}

export interface WrappedTextProps {
  text: string;
  color?: string;
}

export function WrappedText({ text, color = palette.text }: WrappedTextProps): React.ReactElement {
  // No width here: with width="100%" Ink cut off the last line of long answers
  return (
    <InkBox flexWrap="wrap" columnGap={1}>
      {toWords(text).map((word, i) => (
        <Text key={i} color={color}>
          {word.map((span, j) => (
            <Text key={j} bold={span.style === 'bold'} color={span.style === 'code' ? palette.accent : color}>
              {span.text}
            </Text>
          ))}
        </Text>
      ))}
    </InkBox>
  );
}
