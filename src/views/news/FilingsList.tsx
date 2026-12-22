/**
 * FilingsList Component
 *
 * Display SEC filings for a company with form type,
 * date, and description.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { FORM_8K_ITEMS, type SECFiling, type CompanyInfo } from '../../services/sec.js';
import { palette } from '../../design/tokens.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { symbols } from '../../design/symbols.js';

export interface FilingsListProps {
  symbol: string;
  filings: SECFiling[];
  companyInfo?: CompanyInfo | null;
}

// Format file size
function formatSize(bytes: number): string {
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)}MB`;
  if (bytes >= 1e3) return `${(bytes / 1e3).toFixed(0)}KB`;
  return `${bytes}B`;
}

const FORM_NAMES: Record<string, string> = {
  '10-K': 'Annual report',
  '10-Q': 'Quarterly report',
  '8-K': 'Company news (current report)',
  '20-F': 'Annual report (foreign company)',
  '6-K': 'Company news (foreign company)',
};

// Nearly every 8-K lists this item, and it says nothing about the news
const EXHIBITS_ITEM = '9.01';

/** What an 8-K is about, or the form's name when the description is only its number */
export function describeFiling(filing: SECFiling): string {
  const topics = (filing.items ?? []).filter(item => item !== EXHIBITS_ITEM).map(item => FORM_8K_ITEMS[item]).filter(Boolean);
  if (topics.length > 0) return topics.join(', ');
  return filing.description === filing.form ? FORM_NAMES[filing.form] ?? filing.form : filing.description;
}

// Get form type color
function getFormColor(form: string): string {
  switch (form) {
    case '10-K':
      return palette.accent;
    case '10-Q':
      return palette.info;
    case '8-K':
      return '#C4A050'; // ochre/warning
    default:
      return palette.text;
  }
}

// Filing row component
function FilingRow({ filing, index }: { filing: SECFiling; index: number }): React.ReactElement {
  const formColor = getFormColor(filing.form);

  return (
    <PanelRow>
      <InkBox width={4}>
        <Text color={palette.textTertiary}>{index + 1}.</Text>
      </InkBox>
      <InkBox width={8}>
        <Text color={formColor}>{filing.form}</Text>
      </InkBox>
      <InkBox width={12}>
        <Text color={palette.textTertiary}>{filing.filingDate}</Text>
      </InkBox>
      <InkBox width={8}>
        <Text color={palette.textTertiary}>{formatSize(filing.size)}</Text>
      </InkBox>
      <InkBox width={42}>
        <Text color={palette.text} wrap="truncate-end">{describeFiling(filing)}</Text>
      </InkBox>
    </PanelRow>
  );
}

export function FilingsListView({ symbol, filings, companyInfo }: FilingsListProps): React.ReactElement {
  return (
    <Panel width={78} title={`${symbol.toUpperCase()} SEC Filings`}>
      {companyInfo && (
        <PanelRow>
          <Text color={palette.textSecondary}>
            {companyInfo.name}
            <Text color={palette.textTertiary}> {symbols.bullet} {companyInfo.sicDescription}</Text>
          </Text>
        </PanelRow>
      )}

      <Section>
        {filings.length === 0 ? (
          <PanelRow>
            <Text color={palette.textTertiary}>No filings found</Text>
          </PanelRow>
        ) : (
          <PanelRow>
            <InkBox width={4}><Text color={palette.textTertiary}>#</Text></InkBox>
            <InkBox width={8}><Text color={palette.textTertiary}>Form</Text></InkBox>
            <InkBox width={12}><Text color={palette.textTertiary}>Filed</Text></InkBox>
            <InkBox width={8}><Text color={palette.textTertiary}>Size</Text></InkBox>
            <Text color={palette.textTertiary}>Description</Text>
          </PanelRow>
        )}
        {filings.map((filing, i) => (
          <FilingRow key={filing.accessionNumber} filing={filing} index={i} />
        ))}
      </Section>

      {filings.length > 0 && (
        <Section>
          <PanelRow>
            <Text color={palette.textTertiary}>Type 'filing 1' to read the first one</Text>
          </PanelRow>
        </Section>
      )}
    </Panel>
  );
}

export default FilingsListView;
