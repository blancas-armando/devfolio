/**
 * AnswerTable Component
 *
 * A Markdown table from an AI answer, with its columns lined up.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { palette } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { useWindowSize } from '../../design/useWindowSize.js';
import { stripControlCodes } from '../../utils/html.js';
import { WrappedText } from './WrappedText.js';

const COLUMN_GAP = 2;
/** The answer's indent, and the same space on the right */
const MARGINS = 4;

const isDivider = (line: string): boolean => /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/.test(line.trim());

/** A table starts with a header and a divider such as |---|---:| */
export function isTableStart(line: string, next = ''): boolean {
  return line.includes('|') && next.includes('|') && isDivider(next);
}

function toCells(line: string): string[] {
  return stripControlCodes(line).trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.replace(/\*\*|`/g, '').trim());
}

const isNumber = (cell: string): boolean => /^[^A-Za-z]*\d[\d.,]*\s*(?:%|x|[KMBT])?$/.test(cell) || /^(?:-+|N\/A|)$/.test(cell);

export function AnswerTable({ lines }: { lines: string[] }): React.ReactElement {
  const { columns } = useWindowSize();
  const header = toCells(lines[0]);
  const rows = lines.slice(2).map(line => header.map((_, i) => toCells(line)[i] ?? ''));
  const widths = header.map((title, i) => Math.max(title.length, ...rows.map(row => row[i].length)));
  const tableWidth = widths.reduce((sum, width) => sum + width + COLUMN_GAP, -COLUMN_GAP);

  // Too wide for the window: one line per row, with the column names written out
  if (tableWidth > columns - MARGINS) {
    return (
      <InkBox flexDirection="column">
        {rows.map((row, i) => (
          <InkBox key={i}>
            <InkBox flexShrink={0}><Text color={palette.textTertiary}>{symbols.bullet} </Text></InkBox>
            <WrappedText text={`**${row[0]}** ${header.slice(1).map((title, j) => `${title}: ${row[j + 1]}`).join(', ')}`} />
          </InkBox>
        ))}
      </InkBox>
    );
  }

  const line = (cells: string[], color: string): React.ReactElement => (
    <InkBox columnGap={COLUMN_GAP}>
      {cells.map((cell, i) => (
        <InkBox key={i} width={widths[i]} flexShrink={0} justifyContent={rows.every(row => isNumber(row[i])) ? 'flex-end' : 'flex-start'}>
          <Text color={color}>{cell}</Text>
        </InkBox>
      ))}
    </InkBox>
  );

  return (
    <InkBox flexDirection="column">
      {line(header, palette.textTertiary)}
      <Text color={palette.border}>{'─'.repeat(tableWidth)}</Text>
      {rows.map((row, i) => <React.Fragment key={i}>{line(row, palette.text)}</React.Fragment>)}
    </InkBox>
  );
}
