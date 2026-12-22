/**
 * EarningsReport Component
 *
 * Comprehensive earnings analysis with quarterly results,
 * guidance, KPIs, and SEC filings.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { EarningsReport } from '../../services/earnings.js';
import { HIDDEN_REVENUE_NOTE } from '../../constants/index.js';
import { WrappedText } from '../../components/output/WrappedText.js';
import { describeFiling } from '../news/FilingsList.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { formatEventDate, formatLargeMoney, formatMoney, formatPercent } from '../../utils/format.js';

export interface EarningsReportProps {
  report: EarningsReport;
}

const LABEL_WIDTH = 20;
const VALUE_WIDTH = 14;

type Currencies = { eps?: string; statements?: string };

/** A figure the AI picked out. It writes "$" for every currency, so use the company's own. */
function formatFigure(value: number | string | null, unit: string, currencies: Currencies): string {
  if (value === null) return 'N/A';
  if (typeof value === 'string') return value;
  if (unit === '%') return `${value.toFixed(1)}%`;
  if (unit === '$') return formatMoney(value, currencies.eps);
  if (unit === '$B' || unit === '$M') return `${formatMoney(value, currencies.statements, 1)}${unit.slice(1)}`;
  return `${value} ${unit}`.trim();
}

// Quarterly result row
function QuarterlyRow({ quarter, revenue, netIncome, eps, comment }: {
  quarter: string;
  revenue: string;
  netIncome: string;
  eps: string;
  comment: string | null;
}): React.ReactElement {
  const commentColor = comment === 'Beat' ? semantic.positive : comment === 'Miss' ? semantic.negative : semantic.warning;

  return (
    <PanelRow>
      <InkBox width={10}>
        <Text color={palette.text}>{quarter}</Text>
      </InkBox>
      <InkBox width={14}>
        <Text color={palette.textTertiary}>{revenue}</Text>
      </InkBox>
      <InkBox width={14}>
        <Text color={palette.text}>{netIncome}</Text>
      </InkBox>
      <InkBox width={11}>
        <Text color={palette.text}>{eps}</Text>
      </InkBox>
      <InkBox width={10}>
        {comment && <Text color={commentColor}>{comment}</Text>}
      </InkBox>
    </PanelRow>
  );
}

// KPI row component
function KPIRow({ name, actual, consensus, comment, unit, currencies }: {
  name: string;
  actual: number | string | null;
  consensus: number | string | null;
  comment: string | null;
  unit: string;
  currencies: Currencies;
}): React.ReactElement {
  const commentColor = comment === 'Beat' ? semantic.positive : comment === 'Miss' ? semantic.negative : semantic.warning;

  return (
    <PanelRow>
      <InkBox width={20}>
        <Text color={palette.textTertiary}>{name}</Text>
      </InkBox>
      <InkBox width={12}>
        <Text color={palette.text}>{formatFigure(actual, unit, currencies)}</Text>
      </InkBox>
      <InkBox width={12}>
        <Text color={palette.textTertiary}>{formatFigure(consensus, unit, currencies)}</Text>
      </InkBox>
      {comment && consensus !== null && (
        <Text color={commentColor}>{comment}</Text>
      )}
    </PanelRow>
  );
}

// Guidance row component
function GuidanceRow({ metric, guidance, change, unit, currencies }: {
  metric: string;
  guidance: number | string | null;
  change: string | null;
  unit: string;
  currencies: Currencies;
}): React.ReactElement {
  const changeColor = change === 'Raised' ? semantic.positive : change === 'Lowered' ? semantic.negative : semantic.warning;

  return (
    <PanelRow>
      <InkBox width={34}>
        <Text color={palette.textTertiary}>{metric}</Text>
      </InkBox>
      <InkBox width={12}>
        <Text color={palette.text}>{formatFigure(guidance, unit, currencies)}</Text>
      </InkBox>
      {change && (
        <Text color={changeColor}>{change}</Text>
      )}
    </PanelRow>
  );
}

function LabelRow({ label, value, color = palette.text }: { label: string; value: string; color?: string }): React.ReactElement {
  return (
    <PanelRow>
      <InkBox width={LABEL_WIDTH}><Text color={palette.textTertiary}>{label}</Text></InkBox>
      <Text color={color}>{value}</Text>
    </PanelRow>
  );
}

function EstimateRow({ label, current, next }: { label: string; current: string; next: string }): React.ReactElement {
  return (
    <PanelRow>
      <InkBox width={LABEL_WIDTH}><Text color={palette.textTertiary}>{label}</Text></InkBox>
      <InkBox width={VALUE_WIDTH}><Text color={palette.text}>{current}</Text></InkBox>
      <Text color={palette.text}>{next}</Text>
    </PanelRow>
  );
}

export function EarningsReportView({ report }: EarningsReportProps): React.ReactElement {
  const profile = report.profile;
  const { beatRate, consecutiveBeats, estimates } = report;
  const currencies: Currencies = { eps: report.epsCurrency, statements: profile?.financialCurrency };
  const formatStatement = (value: number | null): string => formatLargeMoney(value, currencies.statements);
  const formatEps = (value: number | null): string => value === null ? 'N/A' : formatMoney(value, currencies.eps);

  return (
    <Panel width={78} title={report.symbol}>
      {/* Company name and next earnings */}
      <PanelRow>
        <Text color={palette.text}>{report.companyName}</Text>
      </PanelRow>
      <PanelRow>
        <Text color={palette.textTertiary}>Earnings Report</Text>
        {report.nextEarningsDate && (
          <>
            <Text color={palette.textTertiary}> {symbols.bullet} Next: </Text>
            <Text color={palette.accent}>
              {formatEventDate(report.nextEarningsDate, { year: 'numeric' })}
            </Text>
          </>
        )}
      </PanelRow>

      {/* Current Price */}
      {profile && (
        <Section>
          <PanelRow>
            <Text bold color={palette.text}>{formatMoney(profile.price, profile.currency)}</Text>
            <Text>  </Text>
            <Text color={profile.changePercent >= 0 ? semantic.positive : semantic.negative}>
              {profile.changePercent >= 0 ? symbols.arrowUp : symbols.arrowDown} {formatMoney(profile.change, profile.currency)} ({formatPercent(profile.changePercent)})
            </Text>
          </PanelRow>
        </Section>
      )}

      {/* Beat/Miss Summary */}
      {beatRate !== null && (
        <Section title="Track Record (adjusted EPS)">
          <LabelRow label="Beat Rate" value={`${beatRate.toFixed(0)}%`} color={beatRate >= 75 ? semantic.positive : beatRate >= 50 ? semantic.warning : semantic.negative} />
          {consecutiveBeats !== null && <LabelRow label="Consecutive Beats" value={String(consecutiveBeats)} />}
        </Section>
      )}

      {/* AI Summary */}
      <Section title="AI Summary">
        <PanelRow>
          <InkBox width={72}>
            <WrappedText color={palette.text} text={report.earningsSummary} />
          </InkBox>
        </PanelRow>
      </Section>

      {/* Quarterly Results */}
      {report.quarterlyResults.length > 0 && (
        <Section title="Quarterly Results">
          <PanelRow>
            <InkBox width={10}><Text color={palette.textTertiary}>Quarter</Text></InkBox>
            <InkBox width={14}><Text color={palette.textTertiary}>Revenue</Text></InkBox>
            <InkBox width={14}><Text color={palette.textTertiary}>Net Income</Text></InkBox>
            <InkBox width={11}><Text color={palette.textTertiary}>Adj. EPS</Text></InkBox>
            <InkBox width={10}><Text color={palette.textTertiary}>vs Est</Text></InkBox>
          </PanelRow>
          {report.quarterlyResults.slice(0, 4).map((q) => (
            <QuarterlyRow
              key={q.quarter}
              quarter={q.quarter}
              revenue={formatStatement(q.revenue.actual)}
              netIncome={formatStatement(q.netIncome.actual)}
              eps={formatEps(q.eps.actual)}
              comment={q.eps.comment}
            />
          ))}
          <PanelRow>
            <Text color={palette.textTertiary}>Adjusted EPS leaves out one-off items; net income includes them.</Text>
          </PanelRow>
          {report.isRevenueHidden && <PanelRow><Text color={palette.textTertiary}>{HIDDEN_REVENUE_NOTE}</Text></PanelRow>}
        </Section>
      )}

      {/* KPIs */}
      {report.kpis.length > 0 && (
        <Section title="Key Performance Indicators">
          <PanelRow>
            <InkBox width={20}><Text color={palette.textTertiary}>Metric</Text></InkBox>
            <InkBox width={12}><Text color={palette.textTertiary}>Actual</Text></InkBox>
            <InkBox width={12}><Text color={palette.textTertiary}>Est</Text></InkBox>
            <Text color={palette.textTertiary}>Result</Text>
          </PanelRow>
          {report.kpis.map((kpi, i) => (
            <KPIRow
              key={i}
              name={kpi.name}
              actual={kpi.actual}
              consensus={kpi.consensus}
              comment={kpi.comment}
              unit={kpi.unit}
              currencies={currencies}
            />
          ))}
        </Section>
      )}

      {/* Guidance */}
      {report.guidance.length > 0 && (
        <Section title="Forward Guidance">
          {report.guidance.map((g, i) => (
            <GuidanceRow
              key={i}
              metric={g.metric}
              guidance={g.guidance}
              change={g.change}
              unit={g.unit}
              currencies={currencies}
            />
          ))}
          {report.guidanceAnalysis && (
            <PanelRow>
              <InkBox width={72}>
                <WrappedText color={palette.textSecondary} text={report.guidanceAnalysis} />
              </InkBox>
            </PanelRow>
          )}
        </Section>
      )}

      {/* Forward Estimates */}
      <Section title="Analyst Estimates">
        <PanelRow>
          <InkBox width={LABEL_WIDTH}><Text color={palette.textTertiary}>Adjusted EPS</Text></InkBox>
          <InkBox width={VALUE_WIDTH}><Text color={palette.textTertiary}>Current</Text></InkBox>
          <Text color={palette.textTertiary}>Next</Text>
        </PanelRow>
        <EstimateRow label="Quarter" current={formatEps(estimates.currentQuarterEps)} next={formatEps(estimates.nextQuarterEps)} />
        <EstimateRow label="Year" current={formatEps(estimates.currentYearEps)} next={formatEps(estimates.nextYearEps)} />
      </Section>

      {/* Key Takeaways */}
      {report.keyTakeaways.length > 0 && (
        <Section title="Key Takeaways">
          {report.keyTakeaways.map((t, i) => (
            <PanelRow key={i}>
              <Text color={palette.accent}>{symbols.bullet} </Text>
              <InkBox width={70}>
                <WrappedText color={palette.text} text={t} />
              </InkBox>
            </PanelRow>
          ))}
        </Section>
      )}

      {/* Performance Trend */}
      {report.performanceTrend && (
        <Section title="Performance Trend">
          <PanelRow>
            <InkBox width={72}>
              <WrappedText color={palette.text} text={report.performanceTrend} />
            </InkBox>
          </PanelRow>
        </Section>
      )}

      {/* SEC Filings */}
      {report.recentFilings.length > 0 && (
        <Section title="Recent SEC Filings">
          {report.recentFilings.slice(0, 5).map((f, i) => (
            <PanelRow key={i}>
              <InkBox width={8}>
                <Text color={palette.accent}>{f.form}</Text>
              </InkBox>
              <InkBox width={12}>
                <Text color={palette.textTertiary}>{f.filingDate}</Text>
              </InkBox>
              <InkBox width={54}>
                <Text color={palette.text} wrap="truncate-end">{describeFiling(f)}</Text>
              </InkBox>
            </PanelRow>
          ))}
        </Section>
      )}

      {/* Outlook */}
      {report.outlook && (
        <Section title="Outlook">
          <PanelRow>
            <InkBox width={72}>
              <WrappedText color={palette.text} text={report.outlook} />
            </InkBox>
          </PanelRow>
        </Section>
      )}

      {/* Footer */}
      <PanelRow>
        <Text color={palette.textTertiary}>
          Generated {report.generatedAt.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
        </Text>
      </PanelRow>
    </Panel>
  );
}

export default EarningsReportView;
