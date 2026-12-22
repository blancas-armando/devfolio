/**
 * AnswerText Component
 *
 * An AI answer: paragraphs, and the lists and tables models write in Markdown.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { palette } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { AnswerTable, isTableStart } from './AnswerTable.js';
import { WrappedText } from './WrappedText.js';

/** The lines of an answer, with the lines of each table grouped together */
function splitTables(lines: string[]): Array<string | string[]> {
  const parts: Array<string | string[]> = [];
  for (let i = 0; i < lines.length; i++) {
    if (!isTableStart(lines[i], lines[i + 1])) {
      parts.push(lines[i]);
      continue;
    }
    let end = i + 2;
    while (lines[end]?.includes('|')) end++;
    parts.push(lines.slice(i, end));
    i = end - 1;
  }
  return parts;
}

export function AnswerText({ text }: { text: string }): React.ReactElement {
  return (
    <InkBox flexDirection="column" marginLeft={2}>
      {splitTables(text.trim().split('\n')).map((line, i) => {
        if (Array.isArray(line)) return <AnswerTable key={i} lines={line} />;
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
