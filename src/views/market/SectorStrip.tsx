/**
 * SectorStrip Component
 *
 * Sectors and their moves on as many lines as they need.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { semantic } from '../../design/tokens.js';
import { formatChange } from '../../utils/format.js';

export interface SectorStripProps {
  sectors: { name: string; changePercent: number }[];
}

export function SectorStrip({ sectors }: SectorStripProps): React.ReactElement {
  return (
    <InkBox width="100%" flexWrap="wrap" columnGap={2}>
      {sectors.map(sector => (
        <InkBox key={sector.name} flexShrink={0}>
          <Text color={sector.changePercent >= 0 ? semantic.positive : semantic.negative}>
            {sector.name} {formatChange(sector.changePercent)}
          </Text>
        </InkBox>
      ))}
    </InkBox>
  );
}
