import React from 'react';
import { describe, expect, it } from 'vitest';
import type { CompanyProfile } from '../../services/market.js';
import { isEvenBox, renderAt } from '../../test/renderAt.js';
import { StockComparisonView } from './StockComparison.js';
import { StockProfile } from './StockProfile.js';

const profile: CompanyProfile = {
  symbol: 'AAPL', name: 'Apple Inc.', description: '', sector: 'Technology', industry: 'Consumer Electronics', industryKey: 'consumer-electronics', website: '', employees: null,
  price: 180.5, currency: 'USD', financialCurrency: 'USD', change: 2.3, changePercent: 1.29, high52w: 199.62, low52w: 124.17, avgVolume: 5e7,
  marketCap: 2.8e12, enterpriseValue: 2.9e12, sharesOutstanding: null, floatShares: null, beta: 1.25,
  revenue: 3.8e11, revenueGrowth: 8.5, grossProfit: null, grossMargin: 43.5, operatingMargin: 30.2, profitMargin: 25.3, returnOnEquity: 141, ebitda: null,
  netIncome: null, eps: 6.33, epsGrowth: null, freeCashFlow: 9.5e10, operatingCashFlow: null, capitalExpenditures: null,
  totalCash: 6e10, totalDebt: 1.1e11, debtToEquity: 1.8, currentRatio: 1, bookValue: 4,
  peRatio: 28.5, forwardPE: 25.2, pegRatio: 2.1, priceToSales: 7.5, priceToBook: 45.2, evToRevenue: 7.8, evToEbitda: 22.5,
  dividendYield: 0.5, dividendRate: 0.96, payoutRatio: 15, exDividendDate: '2026-11-09',
  targetPrice: 200, targetHigh: 220, targetLow: 180, recommendationKey: 'strong_buy', numberOfAnalysts: 35,
  asOfDate: new Date('2026-12-22T21:00:00Z'), oneMonthReturn: 3.2, threeMonthReturn: 8.5, sixMonthReturn: 12.4, ytdReturn: 15.2,
  oneYearReturn: 25.8, threeYearReturn: null, fiveYearReturn: null, tenYearReturn: null, historicalPrices: [],
  historicalData: Array.from({ length: 64 }, (_, i) => ({ date: new Date(Date.UTC(2026, 8, 20 + i, 15)), close: 170 + i / 6 })),
};

const hsbc: CompanyProfile = {
  ...profile, symbol: 'HSBA.L', name: 'HSBC Holdings plc', currency: 'GBp', price: 1201, change: -8, changePercent: -0.66, marketCap: 2.05e11, eps: 1.14,
};
const tsmc: CompanyProfile = {
  ...profile, symbol: 'TSM', name: 'Taiwan Semiconductor Manufacturing Company Limited', financialCurrency: 'TWD', revenue: 3.81e12, freeCashFlow: -1.2e11,
};

const lineWith = (frame: string, label: string): string => frame.split('\n').find(line => line.includes(label)) ?? '';

describe('StockProfile', () => {
  it('says which charts work when there are too few prices for one', () => {
    const { lastFrame } = renderAt(80, <StockProfile profile={{ ...profile, historicalData: [] }} timeframe="1d" />);
    expect(lastFrame()).toContain('Try 1m, 3m, 6m, 1y, 5y or max');
  });

  it('has the price in the first and last rows', () => {
    const lines = renderAt(80, <StockProfile profile={profile} />).lastFrame().trim().split('\n');
    expect(lines[0]).toContain('AAPL  $180.50  ▲ +1.29%');
    expect(lines.at(-2)).toContain('$180.50');
    expect(isEvenBox(lines.join('\n'))).toBe(true);
  });

  it('shows pence for the price and pounds for the market value', () => {
    const frame = renderAt(80, <StockProfile profile={hsbc} />).lastFrame();
    expect(frame).toContain('HSBA.L  1,201.00p  ▼ -0.66%');
    expect(lineWith(frame, 'Market Cap')).toContain('£205.00B');
  });

  it('shows statement amounts in the currency of the statements', () => {
    const frame = renderAt(80, <StockProfile profile={tsmc} />).lastFrame();
    expect(lineWith(frame, 'Revenue (TTM)')).toContain('NT$3.81T');
    expect(lineWith(frame, 'Free Cash Flow')).toContain('-NT$120.00B');
  });

  it("says why a bank's revenue is missing", () => {
    const bank: CompanyProfile = {
      ...profile, sector: 'Financial Services', revenue: null, revenueGrowth: null, grossMargin: null, operatingMargin: null, profitMargin: null, freeCashFlow: null,
    };
    const frame = renderAt(80, <StockProfile profile={bank} />).lastFrame().trim();
    expect(frame).toMatch(/Financials.*\n.*Revenue isn't shown/);
    expect(isEvenBox(frame)).toBe(true);
  });

  it('shows related stocks in their own currency, long symbols and prices included', () => {
    const related = { symbol: '000660.KS', name: 'SK hynix', price: 1182000, currency: 'KRW', changePercent: -5.2, marketCap: null, peRatio: null, score: 1 };
    const frame = renderAt(80, <StockProfile profile={profile} relatedStocks={[related]} />).lastFrame().trim();
    expect(lineWith(frame, '000660.KS')).toMatch(/000660\.KS +SK hynix +₩1,182,000 +▼5\.2%/);
    expect(isEvenBox(frame)).toBe(true);
  });

  it('says why there is no quick take', () => {
    const frame = renderAt(80, <StockProfile profile={profile} quickTake={null} aiError="Your sign-in ended. Type setup." />).lastFrame().trim();
    expect(frame).toContain('Your sign-in ended. Type setup.');
    expect(isEvenBox(frame)).toBe(true);
  });
});

describe('StockComparisonView', () => {
  it('never calls a loss or a missing ratio the best, and stars ties', () => {
    const loss = { ...profile, symbol: 'RIVN', peRatio: -4, evToEbitda: 0, eps: -0.63 };
    const twin = { ...profile, symbol: 'TWIN', peRatio: 28.52 };
    const frame = renderAt(80, <StockComparisonView stocks={[profile, loss, twin]} />).lastFrame();
    expect(lineWith(frame, 'P/E Ratio')).toMatch(/28\.5 ★ +-4\.0 +28\.5 ★/);
    expect(lineWith(frame, 'EV/EBITDA')).toMatch(/22\.5 ★ +0\.0 +22\.5 ★/);
    expect(lineWith(frame, 'EPS')).toContain('-$0.63');
  });

  it('calls nothing the best when only one stock has the number', () => {
    const frame = renderAt(80, <StockComparisonView stocks={[profile, { ...profile, symbol: 'HSBA.L', priceToSales: null }]} />).lastFrame();
    expect(lineWith(frame, 'P/S Ratio')).not.toContain('★');
  });

  it('counts no debt as the lowest debt', () => {
    const frame = renderAt(80, <StockComparisonView stocks={[profile, { ...profile, symbol: 'ANET', totalDebt: 0 }]} />).lastFrame();
    expect(lineWith(frame, 'Total Debt')).toMatch(/\$110\.00B +\$0\.00 ★/);
  });

  it('keeps an even box with four stocks and does not rank different currencies', () => {
    const frame = renderAt(80, <StockComparisonView stocks={[profile, hsbc, tsmc, { ...profile, symbol: 'MSFT' }]} />).lastFrame().trim();
    expect(isEvenBox(frame)).toBe(true);
    expect(lineWith(frame, 'Revenue')).not.toContain('★');
  });
});
