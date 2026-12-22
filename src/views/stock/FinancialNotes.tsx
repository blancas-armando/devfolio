import React from 'react';
import { Text } from 'ink';
import type { CompanyProfile } from '../../services/market.js';
import { PanelRow } from '../../components/core/Panel/index.js';
import { ADJUSTED_NOTE, HIDDEN_REVENUE_NOTE } from '../../constants/index.js';
import { palette } from '../../design/tokens.js';

/** Financial companies always have revenue, so a missing one was left out on purpose */
export const hasHiddenRevenue = ({ revenue, sector }: CompanyProfile): boolean => revenue === null && sector === 'Financial Services';

/** What to know about the revenue and margins above it */
export function FinancialNotes({ stocks }: { stocks: CompanyProfile[] }): React.ReactElement {
  const notes = [
    stocks.some(stock => stock.isOperatingMarginAdjusted) && ADJUSTED_NOTE,
    stocks.some(hasHiddenRevenue) && HIDDEN_REVENUE_NOTE,
  ].filter(note => note !== false);

  return <>{notes.map(note => <PanelRow key={note}><Text color={palette.textTertiary}>{note}</Text></PanelRow>)}</>;
}
