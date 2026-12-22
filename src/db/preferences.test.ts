/**
 * Learning preferences from what users say about themselves
 */

import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { closeDb } from './index.js';
import { clearAllPreferences, getPreference, inferPreferences, learnFromText } from './preferences.js';

const infer = (text: string) => Object.fromEntries(inferPreferences(text).map(({ key, value }) => [key, value]));

describe('inferPreferences', () => {
  it.each([
    ['I prefer conservative, dividend-focused investments', { risk_tolerance: 'conservative', investment_style: 'income', dividend_focus: 'yes' }],
    ["I'm interested in tech and healthcare stocks", { sectors_interest: 'technology,healthcare' }],
    ["Hi, I'm a growth investor and I trade options.", { investment_style: 'growth', options_interest: 'yes' }],
    ['My risk tolerance is low', { risk_tolerance: 'conservative' }],
    ["I'm saving for retirement", { time_horizon: 'long' }],
  ])('learns from "%s"', (text, expected) => {
    expect(infer(text)).toEqual(expected);
  });

  it.each([
    ['I do not want crypto', { crypto_interest: 'no' }],
    ['I don\u2019t trade options', { options_interest: 'no' }],
    ['I never buy bitcoin', { crypto_interest: 'no' }],
    ['I want to avoid oil stocks', { sectors_avoid: 'energy' }],
    ["I like tech but I don't like banks", { sectors_interest: 'technology', sectors_avoid: 'finance' }],
    ["I'm not a conservative investor", {}],
  ])('respects "%s"', (text, expected) => {
    expect(infer(text)).toEqual(expected);
  });

  it.each([
    'I like small-cap stocks, not crypto',
    'I want to know how crypto works',
    'I want NVDA revenue growth',
    'What input cost pressure does Walmart have',
    'Should I buy tech stocks?',
    'should I buy crypto',
    'I want to know the value of AAPL',
    'I want the value of my portfolio',
    'I want to compare growth stocks',
    'Is NVDA a growth stock',
    'Quick call: is oil up',
    'My friend and I talked about crypto',
    'If I like crypto what should I buy',
    'Tell me about dividend stocks',
    'I like how Apple handles technology',
  ])('learns nothing from "%s"', (text) => {
    expect(infer(text)).toEqual({});
  });
});

describe('learnFromText', () => {
  beforeEach(() => { clearAllPreferences(); });
  afterAll(closeDb);

  it('lets the latest statement win', () => {
    learnFromText('I like crypto');
    learnFromText('I like crypto');
    expect(learnFromText('I do not want crypto')).toMatchObject([{ value: 'no', action: 'updated' }]);
    expect(getPreference('crypto_interest')?.value).toBe('no');
  });

  it('adds up sectors and moves one the user no longer wants', () => {
    learnFromText('I like tech stocks');
    learnFromText('I like healthcare stocks');
    learnFromText('I avoid tech stocks');
    expect(getPreference('sectors_interest')?.value).toBe('healthcare');
    expect(getPreference('sectors_avoid')?.value).toBe('technology');
  });
});
