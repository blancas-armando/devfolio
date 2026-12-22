/**
 * FinancialsView Component
 *
 * Displays financial statements (income, balance sheet, cash flow)
 * in a clean tabular format with proper bordered panels.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { FinancialStatements, IncomeStatementRow, BalanceSheetRow, CashFlowRow } from '../../services/financials.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette } from '../../design/tokens.js';
import { borders } from '../../design/borders.js';
import { ADJUSTED_NOTE, HIDDEN_REVENUE_NOTE } from '../../constants/index.js';
import { formatLargeMoney, formatMoney } from '../../utils/format.js';

export interface FinancialsViewProps {
  statements: FinancialStatements;
  statementType?: 'income' | 'balance' | 'cashflow' | 'all';
}

// Format date as fiscal year or, for quarters, the month it ended, because fiscal quarters
// rarely match the calendar (Apple's Q4 ends in September)
function formatPeriod(date: Date, isQuarterly: boolean): string {
  if (isQuarterly) return date.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
  return `FY${date.getUTCFullYear()}`;
}

// Row component for financial data
function FinRow({ label, values, highlight }: { label: string; values: (string | null)[]; highlight?: boolean }): React.ReactElement | null {
  // Yahoo leaves some lines out for some companies; a row of dashes says nothing
  if (values.every(v => v === null)) return null;

  const labelColor = highlight ? palette.text : palette.textTertiary;
  const valueColor = highlight ? palette.text : palette.textSecondary;

  return (
    <PanelRow>
      <InkBox width={22}>
        <Text color={labelColor}>{label}</Text>
      </InkBox>
      {values.map((v, i) => (
        <InkBox key={i} width={14}>
          <Text color={v?.startsWith('-') ? palette.negative : valueColor}>{v ?? '-'}</Text>
        </InkBox>
      ))}
    </PanelRow>
  );
}

// Header row for fiscal years
function HeaderRow({ years }: { years: string[] }): React.ReactElement {
  return (
    <PanelRow>
      <InkBox width={22}>
        <Text color={palette.textTertiary}></Text>
      </InkBox>
      {years.map((y, i) => (
        <InkBox key={i} width={14}>
          <Text bold color={palette.accent}>{y}</Text>
        </InkBox>
      ))}
    </PanelRow>
  );
}

// Subsection label row
function SubsectionLabel({ label }: { label: string }): React.ReactElement {
  return (
    <PanelRow>
      <Text color={palette.textTertiary} bold>{label}</Text>
    </PanelRow>
  );
}

// Empty row for spacing
function EmptyRow(): React.ReactElement {
  return <PanelRow><Text> </Text></PanelRow>;
}

// Income Statement Section
function IncomeStatementSection({ data, isQuarterly, currency, isRevenueHidden }: { data: IncomeStatementRow[]; isQuarterly: boolean; currency: string; isRevenueHidden: boolean }): React.ReactElement {
  const years = data.slice(0, 4).map(d => formatPeriod(d.endDate, isQuarterly));
  const amount = (value: number | null): string | null => value === null ? null : formatLargeMoney(value, currency);
  const marked = (value: number | null, isAdjusted: boolean): string | null => isAdjusted ? `${amount(value)}*` : amount(value);
  const hasAdjusted = data.slice(0, 4).some(d => d.isOperatingIncomeAdjusted || d.isEbitdaAdjusted);

  return (
    <Section title="Income Statement">
      <HeaderRow years={years} />
      <FinRow label="Revenue" values={data.slice(0, 4).map(d => amount(d.totalRevenue))} highlight />
      <FinRow label="Cost of Revenue" values={data.slice(0, 4).map(d => amount(d.costOfRevenue))} />
      <FinRow label="Gross Profit" values={data.slice(0, 4).map(d => amount(d.grossProfit))} highlight />
      <FinRow label="Operating Expenses" values={data.slice(0, 4).map(d => amount(d.operatingExpenses))} />
      <FinRow label="Operating Income" values={data.slice(0, 4).map(d => marked(d.operatingIncome, d.isOperatingIncomeAdjusted))} highlight />
      <FinRow label="Interest Expense" values={data.slice(0, 4).map(d => amount(d.interestExpense))} />
      <FinRow label="Pre-Tax Income" values={data.slice(0, 4).map(d => amount(d.incomeBeforeTax))} />
      <FinRow label="Tax Expense" values={data.slice(0, 4).map(d => amount(d.incomeTaxExpense))} />
      <FinRow label="Net Income" values={data.slice(0, 4).map(d => amount(d.netIncome))} highlight />
      <EmptyRow />
      <FinRow label="EBITDA" values={data.slice(0, 4).map(d => marked(d.ebitda, d.isEbitdaAdjusted))} highlight />
      <FinRow label="Basic EPS" values={data.slice(0, 4).map(d => d.basicEPS === null ? null : formatMoney(d.basicEPS, currency))} />
      <FinRow label="Diluted EPS" values={data.slice(0, 4).map(d => d.dilutedEPS === null ? null : formatMoney(d.dilutedEPS, currency))} />
      {hasAdjusted && <PanelRow><Text color={palette.textTertiary}>{ADJUSTED_NOTE}</Text></PanelRow>}
      {isRevenueHidden && <PanelRow><Text color={palette.textTertiary}>{HIDDEN_REVENUE_NOTE}</Text></PanelRow>}
    </Section>
  );
}

// Balance Sheet Section
function BalanceSheetSection({ data, isQuarterly, currency }: { data: BalanceSheetRow[]; isQuarterly: boolean; currency: string }): React.ReactElement {
  const years = data.slice(0, 4).map(d => formatPeriod(d.endDate, isQuarterly));
  const amount = (value: number | null): string | null => value === null ? null : formatLargeMoney(value, currency);

  return (
    <Section title="Balance Sheet">
      <HeaderRow years={years} />
      <SubsectionLabel label="Assets" />
      <FinRow label="  Cash & Equivalents" values={data.slice(0, 4).map(d => amount(d.cash))} />
      <FinRow label="  Short-Term Invest." values={data.slice(0, 4).map(d => amount(d.shortTermInvestments))} />
      <FinRow label="  Receivables" values={data.slice(0, 4).map(d => amount(d.netReceivables))} />
      <FinRow label="  Inventory" values={data.slice(0, 4).map(d => amount(d.inventory))} />
      <FinRow label="Total Current Assets" values={data.slice(0, 4).map(d => amount(d.totalCurrentAssets))} highlight />
      <FinRow label="  PP&E" values={data.slice(0, 4).map(d => amount(d.propertyPlantEquipment))} />
      <FinRow label="  Goodwill" values={data.slice(0, 4).map(d => amount(d.goodwill))} />
      <FinRow label="Total Assets" values={data.slice(0, 4).map(d => amount(d.totalAssets))} highlight />
      <EmptyRow />
      <SubsectionLabel label="Liabilities" />
      <FinRow label="  Accounts Payable" values={data.slice(0, 4).map(d => amount(d.accountsPayable))} />
      <FinRow label="  Short-Term Debt" values={data.slice(0, 4).map(d => amount(d.shortTermDebt))} />
      <FinRow label="Total Current Liab." values={data.slice(0, 4).map(d => amount(d.totalCurrentLiabilities))} highlight />
      <FinRow label="  Long-Term Debt" values={data.slice(0, 4).map(d => amount(d.longTermDebt))} />
      <FinRow label="Total Liabilities" values={data.slice(0, 4).map(d => amount(d.totalLiabilities))} highlight />
      <EmptyRow />
      <SubsectionLabel label="Equity" />
      <FinRow label="  Common Stock" values={data.slice(0, 4).map(d => amount(d.commonStock))} />
      <FinRow label="  Retained Earnings" values={data.slice(0, 4).map(d => amount(d.retainedEarnings))} />
      <FinRow label="  Treasury Stock" values={data.slice(0, 4).map(d => amount(d.treasuryStock))} />
      <FinRow label="Total Equity" values={data.slice(0, 4).map(d => amount(d.totalStockholderEquity))} highlight />
    </Section>
  );
}

// Cash Flow Section
function CashFlowSection({ data, isQuarterly, currency }: { data: CashFlowRow[]; isQuarterly: boolean; currency: string }): React.ReactElement {
  const years = data.slice(0, 4).map(d => formatPeriod(d.endDate, isQuarterly));
  const amount = (value: number | null): string | null => value === null ? null : formatLargeMoney(value, currency);

  return (
    <Section title="Cash Flow Statement">
      <HeaderRow years={years} />
      <SubsectionLabel label="Operating Activities" />
      <FinRow label="  Net Income" values={data.slice(0, 4).map(d => amount(d.netIncome))} />
      <FinRow label="  Depreciation" values={data.slice(0, 4).map(d => amount(d.depreciation))} />
      <FinRow label="  Working Capital" values={data.slice(0, 4).map(d => amount(d.changeInWorkingCapital))} />
      <FinRow label="Operating Cash Flow" values={data.slice(0, 4).map(d => amount(d.operatingCashFlow))} highlight />
      <EmptyRow />
      <SubsectionLabel label="Investing Activities" />
      <FinRow label="  CapEx" values={data.slice(0, 4).map(d => amount(d.capitalExpenditures))} />
      <FinRow label="  Acquisitions" values={data.slice(0, 4).map(d => amount(d.acquisitions))} />
      <FinRow label="Investing Cash Flow" values={data.slice(0, 4).map(d => amount(d.investingCashFlow))} highlight />
      <EmptyRow />
      <SubsectionLabel label="Financing Activities" />
      <FinRow label="  Dividends Paid" values={data.slice(0, 4).map(d => amount(d.dividendsPaid))} />
      <FinRow label="  Stock Repurchased" values={data.slice(0, 4).map(d => amount(d.stockRepurchased))} />
      <FinRow label="  Debt Repayment" values={data.slice(0, 4).map(d => amount(d.debtRepayment))} />
      <FinRow label="Financing Cash Flow" values={data.slice(0, 4).map(d => amount(d.financingCashFlow))} highlight />
      <EmptyRow />
      <FinRow label="Free Cash Flow" values={data.slice(0, 4).map(d => amount(d.freeCashFlow))} highlight />
      <FinRow label="Net Change in Cash" values={data.slice(0, 4).map(d => amount(d.netChangeInCash))} />
    </Section>
  );
}

export function FinancialsView({ statements, statementType = 'all' }: FinancialsViewProps): React.ReactElement {
  const showIncome = statementType === 'all' || statementType === 'income';
  const showBalance = statementType === 'all' || statementType === 'balance';
  const showCashFlow = statementType === 'all' || statementType === 'cashflow';
  const isQuarterly = statements.period === 'quarterly';
  const periodLabel = isQuarterly ? 'Quarterly' : 'Annual';

  return (
    <Panel width={78} title={statements.symbol}>
      {/* Header info */}
      <PanelRow>
        <Text color={palette.text}>{statements.name}</Text>
      </PanelRow>
      <PanelRow>
        <Text color={palette.textTertiary}>Financial Statements ({periodLabel}, {statements.currency})</Text>
        <Text color={palette.textTertiary}> {borders.vertical} FY ends </Text>
        <Text color={palette.textSecondary}>{statements.fiscalYearEnd}</Text>
      </PanelRow>
      <PanelRow>
        <Text color={palette.textMuted}>
          {isQuarterly ? "Use 'fin " + statements.symbol + "' for annual" : "Use 'fin " + statements.symbol + " q' for quarterly"}
        </Text>
      </PanelRow>

      {/* Income Statement */}
      {showIncome && statements.incomeStatements.length > 0 && (
        <IncomeStatementSection
          data={statements.incomeStatements}
          isQuarterly={isQuarterly}
          currency={statements.currency}
          isRevenueHidden={statements.isRevenueHidden}
        />
      )}

      {/* Balance Sheet */}
      {showBalance && statements.balanceSheets.length > 0 && (
        <BalanceSheetSection data={statements.balanceSheets} isQuarterly={isQuarterly} currency={statements.currency} />
      )}

      {/* Cash Flow */}
      {showCashFlow && statements.cashFlows.length > 0 && (
        <CashFlowSection data={statements.cashFlows} isQuarterly={isQuarterly} currency={statements.currency} />
      )}
    </Panel>
  );
}

export default FinancialsView;
