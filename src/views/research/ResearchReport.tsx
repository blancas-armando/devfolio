/**
 * ResearchReport Component
 *
 * Comprehensive AI-generated research report with
 * executive summary, analysis, and investment thesis.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { ResearchReport } from '../../services/research.js';
import { WrappedText } from '../../components/output/WrappedText.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { FinancialNotes } from '../stock/FinancialNotes.js';
import { formatLargeMoney, formatMoney, formatPercent, formatPercentValue, majorCurrency } from '../../utils/format.js';

export interface ResearchReportProps {
  report: ResearchReport;
}

// Metric row component
function MetricRow({ label, value, valueColor }: {
  label: string;
  value: string;
  valueColor?: string;
}): React.ReactElement {
  return (
    <>
      <InkBox width={18}>
        <Text color={palette.textTertiary}>{label}</Text>
      </InkBox>
      <Text color={valueColor ?? palette.text}>{value}</Text>
    </>
  );
}

// Bullet point component
function BulletPoint({ text, color }: { text: string; color?: string }): React.ReactElement {
  return (
    <PanelRow>
      <Text color={color ?? palette.text}>{symbols.bullet} </Text>
      <InkBox width={70}>
        <WrappedText color={color ?? palette.text} text={text} />
      </InkBox>
    </PanelRow>
  );
}

export function ResearchReportView({ report }: ResearchReportProps): React.ReactElement {
  const profile = report.data.profile;
  const isUp = profile.changePercent >= 0;
  const formatPrice = (value: number | null): string => value === null ? 'N/A' : formatMoney(value, profile.currency);

  return (
    <Panel width={78} title={report.symbol}>
      {/* Company name and date */}
      <PanelRow>
        <Text color={palette.text}>{report.companyName}</Text>
      </PanelRow>
      <PanelRow>
        <Text color={palette.textTertiary}>
          Research Report {symbols.bullet} {report.generatedAt.toLocaleDateString('en-US', {
            month: 'long',
            day: 'numeric',
            year: 'numeric',
          })}
        </Text>
      </PanelRow>

      {/* Current Price */}
      <Section>
        <PanelRow>
          <Text bold color={palette.text}>{formatPrice(profile.price)}</Text>
          <Text>  </Text>
          <Text color={isUp ? semantic.positive : semantic.negative}>
            {isUp ? symbols.arrowUp : symbols.arrowDown} {formatPrice(profile.change)} ({formatPercent(profile.changePercent)})
          </Text>
        </PanelRow>
        <PanelRow>
          <Text color={palette.textTertiary}>Mkt Cap: </Text>
          <Text color={palette.text}>{formatLargeMoney(profile.marketCap, profile.currency)}</Text>
          <Text color={palette.textTertiary}>  P/E: </Text>
          <Text color={palette.text}>{profile.peRatio?.toFixed(1) ?? 'N/A'}</Text>
          <Text color={palette.textTertiary}>  Sector: </Text>
          <Text color={palette.text}>{profile.sector}</Text>
        </PanelRow>
      </Section>

      {/* Executive Summary */}
      <Section title="Executive Summary">
        <PanelRow>
          <InkBox width={72}>
            <WrappedText color={palette.text} text={report.executiveSummary} />
          </InkBox>
        </PanelRow>
      </Section>

      {/* Business Overview */}
      <Section title="Business Overview">
        <PanelRow>
          <InkBox width={72}>
            <WrappedText color={palette.text} text={report.businessOverview} />
          </InkBox>
        </PanelRow>
      </Section>

      {/* Key Segments */}
      {report.keySegments.length > 0 && (
        <Section title="Key Segments">
          {report.keySegments.map((seg, i) => (
            <BulletPoint key={i} text={seg} />
          ))}
        </Section>
      )}

      {/* Competitive Position */}
      <Section title="Competitive Position">
        <PanelRow>
          <InkBox width={72}>
            <WrappedText color={palette.text} text={report.competitivePosition} />
          </InkBox>
        </PanelRow>
      </Section>

      {/* Financial Highlights */}
      <Section title="Financial Highlights">
        <PanelRow>
          <InkBox width={36}>
            <MetricRow label="Revenue (TTM)" value={formatLargeMoney(profile.revenue, profile.financialCurrency)} />
          </InkBox>
          <InkBox width={36}>
            <MetricRow label="EPS" value={profile.eps === null ? 'N/A' : formatMoney(profile.eps, majorCurrency(profile.currency))} />
          </InkBox>
        </PanelRow>
        <PanelRow>
          <InkBox width={36}>
            <MetricRow
              label="Qtr Revenue YoY"
              value={formatPercentValue(profile.revenueGrowth)}
              valueColor={profile.revenueGrowth === null ? palette.text : profile.revenueGrowth >= 0 ? semantic.positive : semantic.negative}
            />
          </InkBox>
          <InkBox width={36}>
            <MetricRow label="P/E Ratio" value={profile.peRatio?.toFixed(1) ?? 'N/A'} />
          </InkBox>
        </PanelRow>
        <PanelRow>
          <InkBox width={36}>
            <MetricRow label="Gross Margin" value={formatPercentValue(profile.grossMargin, false)} />
          </InkBox>
          <InkBox width={36}>
            <MetricRow label="Forward P/E" value={profile.forwardPE?.toFixed(1) ?? 'N/A'} />
          </InkBox>
        </PanelRow>
        <PanelRow>
          <InkBox width={36}>
            <MetricRow label={`Operating Margin${profile.isOperatingMarginAdjusted ? '*' : ''}`} value={formatPercentValue(profile.operatingMargin, false)} />
          </InkBox>
          <InkBox width={36}>
            <MetricRow label="Free Cash Flow" value={formatLargeMoney(profile.freeCashFlow, profile.financialCurrency)} />
          </InkBox>
        </PanelRow>
        <FinancialNotes stocks={[profile]} />
        <PanelRow>
          <InkBox width={72}>
            <WrappedText color={palette.textSecondary} text={report.financialHighlights} />
          </InkBox>
        </PanelRow>
      </Section>

      {/* Catalysts */}
      {report.catalysts.length > 0 && (
        <Section title="Catalysts">
          {report.catalysts.map((cat, i) => (
            <BulletPoint key={i} text={cat} color={semantic.positive} />
          ))}
        </Section>
      )}

      {/* Risks */}
      {report.risks.length > 0 && (
        <Section title="Key Risks">
          {report.risks.map((risk, i) => (
            <BulletPoint key={i} text={risk} color={semantic.negative} />
          ))}
        </Section>
      )}

      {/* Bull/Bear Case */}
      <Section title="Investment Cases">
        <PanelRow>
          <InkBox flexShrink={0}><Text bold color={semantic.positive}>{symbols.arrowUp} Bull Case: </Text></InkBox>
          <WrappedText text={report.bullCase} />
        </PanelRow>
        <PanelRow><Text> </Text></PanelRow>
        <PanelRow>
          <InkBox flexShrink={0}><Text bold color={semantic.negative}>{symbols.arrowDown} Bear Case: </Text></InkBox>
          <WrappedText text={report.bearCase} />
        </PanelRow>
      </Section>

      {/* Analyst Targets */}
      {profile.targetPrice !== null && (
        <Section title="Analyst Consensus">
          <PanelRow>
            <InkBox width={18}>
              <Text color={palette.textTertiary}>Target Price</Text>
            </InkBox>
            <Text color={palette.accent}>{formatPrice(profile.targetPrice)}</Text>
            <Text color={palette.textTertiary}>  (</Text>
            <Text color={profile.targetPrice > profile.price ? semantic.positive : semantic.negative}>
              {profile.targetPrice > profile.price ? '+' : ''}{(((profile.targetPrice - profile.price) / profile.price) * 100).toFixed(1)}%
            </Text>
            <Text color={palette.textTertiary}>)</Text>
          </PanelRow>
          <PanelRow>
            <InkBox width={18}>
              <Text color={palette.textTertiary}>Range</Text>
            </InkBox>
            <Text color={palette.text}>
              {formatPrice(profile.targetLow)} - {formatPrice(profile.targetHigh)}
            </Text>
          </PanelRow>
          <PanelRow>
            <InkBox width={18}>
              <Text color={palette.textTertiary}>Rating</Text>
            </InkBox>
            <Text color={palette.accent}>{profile.recommendationKey?.replace('_', ' ').toUpperCase() ?? 'N/A'}</Text>
            {profile.numberOfAnalysts !== null && (
              <Text color={palette.textTertiary}> ({profile.numberOfAnalysts} analysts)</Text>
            )}
          </PanelRow>
        </Section>
      )}

      {/* Conclusion */}
      <Section title="Conclusion">
        <PanelRow>
          <InkBox width={72}>
            <WrappedText color={palette.text} text={report.conclusion} />
          </InkBox>
        </PanelRow>
      </Section>

      {/* Footer */}
      <PanelRow>
        <Text color={palette.textTertiary}>
          AI-generated analysis {symbols.bullet} Not financial advice
        </Text>
      </PanelRow>
    </Panel>
  );
}

export default ResearchReportView;
