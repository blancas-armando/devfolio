/**
 * Financial Statements Service
 * Fetches income statement, balance sheet, and cash flow data
 */

import { getCached, nullIfUnknownSymbol, setCache } from './market/client.js';
import { getQuoteSummary } from './market/quoteSummary.js';
import { getEbitda, getFreeCashFlow, getNumber, getOperatingIncome, getRevenue, getStatements, isRevenueHidden } from './market/statements.js';
import { majorCurrency } from '../utils/format.js';
import { CACHE_TTL } from '../constants/index.js';

export type FinancialsPeriod = 'annual' | 'quarterly';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface IncomeStatementRow {
  endDate: Date;
  totalRevenue: number | null;
  costOfRevenue: number | null;
  grossProfit: number | null;
  operatingExpenses: number | null;
  operatingIncome: number | null;
  /** Without special charges, as the reported figure is missing */
  isOperatingIncomeAdjusted: boolean;
  interestExpense: number | null;
  incomeBeforeTax: number | null;
  incomeTaxExpense: number | null;
  netIncome: number | null;
  ebitda: number | null;
  /** Without special charges, as the reported figure is missing */
  isEbitdaAdjusted: boolean;
  basicEPS: number | null;
  dilutedEPS: number | null;
}

export interface BalanceSheetRow {
  endDate: Date;
  // Assets
  totalAssets: number | null;
  totalCurrentAssets: number | null;
  cash: number | null;
  shortTermInvestments: number | null;
  netReceivables: number | null;
  inventory: number | null;
  totalNonCurrentAssets: number | null;
  propertyPlantEquipment: number | null;
  goodwill: number | null;
  intangibleAssets: number | null;
  // Liabilities
  totalLiabilities: number | null;
  totalCurrentLiabilities: number | null;
  accountsPayable: number | null;
  shortTermDebt: number | null;
  totalNonCurrentLiabilities: number | null;
  longTermDebt: number | null;
  // Equity
  totalStockholderEquity: number | null;
  commonStock: number | null;
  retainedEarnings: number | null;
  treasuryStock: number | null;
}

export interface CashFlowRow {
  endDate: Date;
  // Operating
  operatingCashFlow: number | null;
  netIncome: number | null;
  depreciation: number | null;
  changeInWorkingCapital: number | null;
  // Investing
  investingCashFlow: number | null;
  capitalExpenditures: number | null;
  acquisitions: number | null;
  // Financing
  financingCashFlow: number | null;
  dividendsPaid: number | null;
  stockRepurchased: number | null;
  debtRepayment: number | null;
  // Summary
  freeCashFlow: number | null;
  netChangeInCash: number | null;
}

export interface FinancialStatements {
  symbol: string;
  name: string;
  /** Currency of the statements, which can differ from the price's */
  currency: string;
  fiscalYearEnd: string;
  period: FinancialsPeriod;
  incomeStatements: IncomeStatementRow[];
  balanceSheets: BalanceSheetRow[];
  cashFlows: CashFlowRow[];
  isRevenueHidden: boolean;
}

// ═══════════════════════════════════════════════════════════════════════════
// Main Function
// ═══════════════════════════════════════════════════════════════════════════

export async function getFinancialStatements(
  symbol: string,
  period: FinancialsPeriod = 'annual'
): Promise<FinancialStatements | null> {
  const cacheKey = `financials:${symbol}:${period}`;
  const cached = getCached<FinancialStatements>(cacheKey);
  if (cached) return cached;

  try {
    let actualPeriod = period;
    let rows = await getStatements(symbol.toUpperCase(), period, 5).catch(() => []);
    // Some companies have no quarterly statements: show the yearly ones instead
    if (rows.length === 0 && period === 'quarterly') {
      actualPeriod = 'annual';
      rows = await getStatements(symbol.toUpperCase(), 'annual', 5).catch(() => []);
    }

    // Get basic info from quoteSummary
    const summaryResult = await getQuoteSummary(symbol.toUpperCase(), ['price', 'financialData', 'defaultKeyStatistics']);

    const price = summaryResult.price;

    if (!price) return null;

    // Parse income statements
    const incomeStatements: IncomeStatementRow[] = rows.map(row => {
      const grossProfit = getNumber(row, 'grossProfit');
      const { amount: operatingIncome, isAdjusted: isOperatingIncomeAdjusted } = getOperatingIncome(row);
      const { amount: ebitda, isAdjusted: isEbitdaAdjusted } = getEbitda(row);
      const operatingExpenses = (grossProfit !== null && operatingIncome !== null)
        ? grossProfit - operatingIncome
        : null;

      return {
        endDate: row.endDate,
        totalRevenue: getRevenue(row),
        costOfRevenue: getNumber(row, 'costOfRevenue'),
        grossProfit,
        operatingExpenses,
        operatingIncome,
        isOperatingIncomeAdjusted,
        interestExpense: getNumber(row, 'interestExpense'),
        incomeBeforeTax: getNumber(row, 'pretaxIncome'),
        incomeTaxExpense: getNumber(row, 'taxProvision'),
        netIncome: getNumber(row, 'netIncome'),
        ebitda,
        isEbitdaAdjusted,
        basicEPS: getNumber(row, 'basicEPS'),
        dilutedEPS: getNumber(row, 'dilutedEPS'),
      };
    });

    // Parse balance sheets
    const balanceSheets: BalanceSheetRow[] = rows.map(row => {
      const totalAssets = getNumber(row, 'totalAssets');
      const totalCurrentAssets = getNumber(row, 'currentAssets');
      const totalLiab = getNumber(row, 'totalLiabilitiesNetMinorityInterest', 'totalLiabilities');
      const totalCurrentLiabilities = getNumber(row, 'currentLiabilities');

      return {
        endDate: row.endDate,
        // Assets
        totalAssets,
        totalCurrentAssets,
        cash: getNumber(row, 'cashAndCashEquivalents', 'cashCashEquivalentsAndShortTermInvestments'),
        shortTermInvestments: getNumber(row, 'otherShortTermInvestments'),
        netReceivables: getNumber(row, 'receivables', 'accountsReceivable'),
        inventory: getNumber(row, 'inventory'),
        totalNonCurrentAssets: (totalAssets !== null && totalCurrentAssets !== null)
          ? totalAssets - totalCurrentAssets
          : null,
        propertyPlantEquipment: getNumber(row, 'netPPE', 'grossPPE'),
        goodwill: getNumber(row, 'goodwill'),
        intangibleAssets: getNumber(row, 'goodwillAndOtherIntangibleAssets'),
        // Liabilities
        totalLiabilities: totalLiab,
        totalCurrentLiabilities,
        accountsPayable: getNumber(row, 'accountsPayable', 'payables'),
        shortTermDebt: getNumber(row, 'currentDebt', 'currentDebtAndCapitalLeaseObligation'),
        totalNonCurrentLiabilities: (totalLiab !== null && totalCurrentLiabilities !== null)
          ? totalLiab - totalCurrentLiabilities
          : null,
        longTermDebt: getNumber(row, 'longTermDebt', 'longTermDebtAndCapitalLeaseObligation'),
        // Equity
        totalStockholderEquity: getNumber(row, 'stockholdersEquity', 'totalEquityGrossMinorityInterest'),
        commonStock: getNumber(row, 'commonStock'),
        retainedEarnings: getNumber(row, 'retainedEarnings'),
        treasuryStock: getNumber(row, 'treasuryStock'),
      };
    });

    // Parse cash flow statements
    const cashFlows: CashFlowRow[] = rows.map(row => ({
      endDate: row.endDate,
      // Operating
      operatingCashFlow: getNumber(row, 'operatingCashFlow'),
      netIncome: getNumber(row, 'netIncome', 'netIncomeFromContinuingOperations'),
      depreciation: getNumber(row, 'depreciationAndAmortization'),
      changeInWorkingCapital: getNumber(row, 'changeInWorkingCapital'),
      // Investing
      investingCashFlow: getNumber(row, 'investingCashFlow'),
      capitalExpenditures: getNumber(row, 'capitalExpenditure'),
      acquisitions: getNumber(row, 'netBusinessPurchaseAndSale'),
      // Financing
      financingCashFlow: getNumber(row, 'financingCashFlow'),
      dividendsPaid: getNumber(row, 'cashDividendsPaid', 'commonStockDividendPaid'),
      stockRepurchased: getNumber(row, 'repurchaseOfCapitalStock'),
      debtRepayment: getNumber(row, 'repaymentOfDebt'),
      // Summary
      freeCashFlow: getFreeCashFlow(row),
      netChangeInCash: getNumber(row, 'changesInCash'),
    }));

    const lastFiscalYearEnd = summaryResult.defaultKeyStatistics?.lastFiscalYearEnd;
    const fiscalYearEnd = lastFiscalYearEnd
      ? new Date(lastFiscalYearEnd).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })
      : 'December';

    const statements: FinancialStatements = {
      symbol: price.symbol ?? symbol.toUpperCase(),
      name: price.longName ?? price.shortName ?? symbol,
      currency: summaryResult.financialData?.financialCurrency ?? majorCurrency(price.currency ?? 'USD'),
      fiscalYearEnd,
      period: actualPeriod,
      incomeStatements,
      balanceSheets,
      cashFlows,
      isRevenueHidden: isRevenueHidden(rows),
    };

    setCache(cacheKey, statements, CACHE_TTL.quote * 4); // Cache longer for statements
    return statements;
  } catch (error) {
    return nullIfUnknownSymbol(error);
  }
}
