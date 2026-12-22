import React from 'react';
import { expect, it } from 'vitest';
import type { CompanyProfile } from '../../services/market.js';
import { isEvenBox, renderAt } from '../../test/renderAt.js';
import { CompsView } from './CompsView.js';

const ko = {
  symbol: 'KO', name: 'The Coca-Cola Company', sector: 'Consumer Defensive', industry: 'Beverages', currency: 'USD', financialCurrency: 'USD',
  marketCap: 4e11, enterpriseValue: 4.2e11, ytdReturn: 33.4, oneYearReturn: -0.2, evToRevenue: 8, evToEbitda: 24, forwardPE: 26,
  revenueGrowth: 7, ebitda: 34, revenue: 100, priceToBook: 11, returnOnEquity: 40, dividendYield: 2.2,
} as CompanyProfile;
const pep: CompanyProfile = { ...ko, symbol: 'PEP', name: 'PepsiCo, Inc.', evToEbitda: 12, forwardPE: 16, revenueGrowth: 6 };
const loss: CompanyProfile = { ...ko, symbol: 'CELH', name: 'Celsius Holdings, Inc.', evToEbitda: -5, forwardPE: 20 };

const print = (columns: number, target = ko, peers = [pep, loss]): string =>
  renderAt(columns, <CompsView comps={{ target, peers, isOwnChoice: false }} />).lastFrame();
const row = (frame: string, label: string): string => frame.split('\n').find(line => line.includes(label)) ?? '';

it('sets the company against the middle value of its peers', () => {
  const frame = print(120);
  expect(row(frame, 'Coca-Cola')).toMatch(/Coca-Cola +KO +\$400B +\$420B +\+33% +0% +8\.0x +24\.0x +26\.0x +\+7% +34\.0%/);
  expect(row(frame, 'CELH')).toContain('loss');
  // The loss has no multiple, so only PepsiCo counts: 24 against 12
  expect(row(frame, 'Vs median')).toMatch(/0% +\+100% +\+44%/);
  expect(frame).toContain('KO trades at 24.0x EV/EBITDA, 100% above the peer median.');
});

it('fits every window from 80 columns', () => {
  for (const columns of [80, 99, 100, 120]) {
    const frame = print(columns);
    expect(isEvenBox(frame), String(columns)).toBe(true);
    expect(frame.includes('EV/Sales') && !frame.includes('A window'), String(columns)).toBe(columns >= 100);
  }
});

it('judges banks by book value and return on equity', () => {
  const bank: CompanyProfile = { ...ko, symbol: 'JPM', sector: 'Financial Services', evToEbitda: null, ebitda: null, priceToBook: 2.3 };
  const frame = print(120, bank, [{ ...bank, symbol: 'BAC', priceToBook: 1.15 }]);
  expect(frame).toContain('JPM trades at 2.3x P/Book, 100% above');
  expect(frame).toContain('ROE');
  expect(frame).not.toContain('EV/EBITDA');
});

it('has no middle size for different currencies', () => {
  expect(row(print(120, ko, [pep, { ...pep, symbol: '7203.T', currency: 'JPY', financialCurrency: 'JPY' }]), 'Peer median')).toMatch(/Peer median +-- +--/);
});
