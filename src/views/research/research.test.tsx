import React from 'react';
import { describe, expect, it } from 'vitest';
import type { EarningsReport } from '../../services/earnings.js';
import type { FinancialStatements } from '../../services/financials.js';
import type { HistoricalAnalysis, HistoricalMetric } from '../../services/history.js';
import { isEvenBox, renderAt } from '../../test/renderAt.js';
import { EarningsReportView } from './EarningsReport.js';
import { FinancialsView } from './FinancialsView.js';
import { HistoryView } from './HistoryView.js';

const quarters = (values: (number | null)[]): HistoricalMetric[] => values.map((value, i) => ({ year: 2026, quarter: 4 - i, value }));
const lineWith = (frame: string, label: string): string => frame.split('\n').find(line => line.includes(label)) ?? '';

const noStatement = {
  totalRevenue: null, costOfRevenue: null, grossProfit: null, operatingExpenses: null, operatingIncome: null, isOperatingIncomeAdjusted: false, interestExpense: null,
  incomeBeforeTax: null, incomeTaxExpense: null, netIncome: null, ebitda: null, isEbitdaAdjusted: false, basicEPS: null, dilutedEPS: null,
};

describe('FinancialsView', () => {
  const statements: FinancialStatements = {
    symbol: 'TSM', name: 'Taiwan Semiconductor', currency: 'TWD', fiscalYearEnd: 'December', period: 'quarterly',
    incomeStatements: [
      { ...noStatement, endDate: new Date('2026-09-30'), totalRevenue: 9.9e11, netIncome: -4.5e8, basicEPS: -0.63 },
      { ...noStatement, endDate: new Date('2026-06-30'), totalRevenue: 9.3e11 },
    ],
    balanceSheets: [], cashFlows: [], isRevenueHidden: false,
  };

  it('names quarters by the month they ended and uses the currency of the statements', () => {
    const frame = renderAt(80, <FinancialsView statements={statements} />).lastFrame().trim();
    expect(frame).toMatch(/Sep 2026 +Jun 2026/);
    expect(lineWith(frame, 'Revenue')).toContain('NT$990.00B');
    expect(lineWith(frame, 'Net Income')).toMatch(/-NT\$450\.00M +-/);
    expect(lineWith(frame, 'Basic EPS')).toContain('-NT$0.63');
    expect(frame).not.toContain('Tax Expense');
    expect(frame).not.toContain('Without special charges');
    expect(isEvenBox(frame)).toBe(true);
  });

  it('marks amounts without special charges and says why revenue is missing', () => {
    const incomeStatements = [{ ...noStatement, endDate: new Date('2025-12-31'), operatingIncome: 4.8e10, isOperatingIncomeAdjusted: true }];
    const frame = renderAt(80, <FinancialsView statements={{ ...statements, incomeStatements, isRevenueHidden: true }} />).lastFrame().trim();
    expect(lineWith(frame, 'Operating Income')).toContain('NT$48.00B*');
    expect(frame).toContain('* Without special charges');
    expect(frame).toContain("Revenue isn't shown");
    expect(isEvenBox(frame)).toBe(true);
  });
});

describe('HistoryView', () => {
  const unknown = { current: null, fiveYearAvg: null, fiveYearHigh: null, fiveYearLow: null };
  const analysis: HistoricalAnalysis = {
    symbol: 'HSBA.L', name: 'HSBC Holdings plc', currency: 'GBp', financialCurrency: 'USD', period: 'quarterly',
    revenueHistory: quarters([5, 4, 3, 2].map(n => n * 1e9)), revenueGrowthRate: 8, isRevenueHidden: false, epsHistory: quarters([0.4, 0.5, null]), epsGrowthRate: null,
    fcfHistory: [], grossMarginHistory: quarters([null, null]), operatingMarginHistory: quarters([30]), isOperatingMarginAdjusted: false, netMarginHistory: [],
    peRatio: unknown, psRatio: unknown, evRevenue: null, evEbitda: null, evFcf: null,
    priceMilestones: { allTimeHigh: 1301, allTimeHighDate: null, allTimeLow: 281.5, allTimeLowDate: null, fiftyTwoWeekHigh: 1301, fiftyTwoWeekLow: 700 },
    dividendHistory: null,
    returns: { oneMonth: 1, threeMonth: null, sixMonth: null, ytd: null, oneYear: null, threeYear: null, fiveYear: null, tenYear: null },
    asOfDate: new Date(),
  };

  it('says how many quarters there really are', () => {
    const frame = renderAt(80, <HistoryView analysis={analysis} />).lastFrame().trim();
    expect(frame).toContain('Financial Trends (4 quarters)');
    expect(frame).toContain('Margin Trends (1 quarter)');
    expect(frame).toContain('1,301.00p');
    expect(lineWith(frame, 'Revenue')).toContain('$5.00B');
    expect(isEvenBox(frame)).toBe(true);
  });
});

describe('EarningsReportView', () => {
  const metric = { actual: null, consensus: null, diff: null, comment: null };
  const report: EarningsReport = {
    symbol: 'TSM', companyName: 'Taiwan Semiconductor', generatedAt: new Date(), profile: null, secInfo: null, nextEarningsDate: null,
    epsCurrency: 'USD', isRevenueHidden: false,
    quarterlyResults: [{ quarter: 'Sep 2026', endDate: new Date('2026-09-30'), revenue: metric, operatingIncome: metric, isOperatingIncomeAdjusted: false, operatingMargin: metric, eps: { ...metric, actual: 0.42 }, netIncome: { ...metric, actual: -1.1e10 } }],
    estimates: {
      currentQuarterEps: 5.16, currentYearEps: 15.4, nextQuarterEps: null, nextYearEps: 19.25,
      currentQuarterRevenue: null, currentYearRevenue: null, numberOfAnalysts: null, currentQuarterEpsGrowth: null,
    },
    kpis: [{ name: 'Capital spending', actual: 9.5, consensus: null, diff: null, comment: null, unit: '$M' }],
    beatRate: null, consecutiveBeats: null,
    recentFilings: [{ accessionNumber: '1', filingDate: '2026-10-29', reportDate: '', form: '8-K', description: '8-K', primaryDocument: '', fileUrl: '', size: 1, items: ['2.02', '9.01'] }],
    latestEarningsRelease: null, keySections: [], recent8KItems: [],
    earningsSummary: 'A summary.', performanceTrend: '', estimatesAnalysis: '', keyTakeaways: [], outlook: '',
  };

  it('has no track record without EPS data, and shows one with it', () => {
    expect(renderAt(80, <EarningsReportView report={report} />).lastFrame()).not.toContain('Track Record');
    const frame = renderAt(80, <EarningsReportView report={{ ...report, beatRate: 75, consecutiveBeats: 0 }} />).lastFrame();
    expect(frame).toContain('Track Record (adjusted EPS)');
    expect(lineWith(frame, 'Beat Rate')).toContain('75%');
  });

  it('lines up the estimates and says what an 8-K was about', () => {
    const frame = renderAt(80, <EarningsReportView report={report} />).lastFrame().trim();
    expect(lineWith(frame, 'Quarter  ')).toBeTruthy();
    expect(frame).toMatch(/Quarter {13}\$5\.16 {9}N\/A/);
    expect(frame).toMatch(/Year {16}\$15\.40 {8}\$19\.25/);
    expect(frame).toMatch(/Net Income +Adj\. EPS/);
    expect(lineWith(frame, 'Sep 2026')).toMatch(/-\$11\.00B +\$0\.42/);
    expect(lineWith(frame, 'Capital spending')).toContain('$9.5M');
    expect(lineWith(frame, '8-K')).toContain('Results of Operations (Earnings)');
    expect(isEvenBox(frame)).toBe(true);
  });

  it('shows what the AI says about the estimates as analyst estimates, not guidance', () => {
    const frame = renderAt(80, <EarningsReportView report={{ ...report, estimatesAnalysis: 'Analysts expect growth.' }} />).lastFrame();
    expect(frame).toMatch(/Analyst Estimates[^]*Year [^]*Analysts expect growth\./);
    expect(frame).not.toContain('Guidance');
  });
});
