import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { PanelRow } from '../core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { formatChange } from '../../utils/format.js';

export type ReturnItem = { label: string; value: number | null };

function returnColor(value: number | null): string {
  if (value === null) return palette.textTertiary;
  return value >= 0 ? semantic.positive : semantic.negative;
}

function ReturnsLine({ items }: { items: ReturnItem[] }): React.ReactElement {
  return (
    <PanelRow>
      {items.map(({ label, value }) => (
        <InkBox key={label} width={12} flexDirection="column">
          <Text color={palette.textTertiary}>{label}</Text>
          <Text color={returnColor(value)}>{value === null ? 'N/A' : formatChange(value)}</Text>
        </InkBox>
      ))}
    </PanelRow>
  );
}

/** Price returns, four periods to a line, inside a panel */
export function ReturnsGrid({ items }: { items: ReturnItem[] }): React.ReactElement {
  return (
    <>
      <ReturnsLine items={items.slice(0, 4)} />
      <PanelRow><Text> </Text></PanelRow>
      <ReturnsLine items={items.slice(4)} />
    </>
  );
}
