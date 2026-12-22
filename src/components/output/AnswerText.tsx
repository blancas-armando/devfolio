/**
 * AnswerText Component
 *
 * An AI answer: paragraphs and the simple lists models write in Markdown.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { palette } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { WrappedText } from './WrappedText.js';

export function AnswerText({ text }: { text: string }): React.ReactElement {
  return (
    <InkBox flexDirection="column" marginLeft={2}>
      {text.trim().split('\n').map((line, i) => {
        if (!line.trim()) return <Text key={i}> </Text>;

        const bullet = line.match(/^(\s*)[-*] (.*)/);
        if (bullet) {
          return (
            <InkBox key={i} marginLeft={bullet[1].length}>
              <InkBox flexShrink={0}><Text color={palette.textTertiary}>{symbols.bullet} </Text></InkBox>
              <WrappedText text={bullet[2]} />
            </InkBox>
          );
        }

        const heading = line.match(/^#{1,6} (.*)/);
        return <WrappedText key={i} text={heading ? `**${heading[1].replaceAll('**', '')}**` : line} />;
      })}
    </InkBox>
  );
}
