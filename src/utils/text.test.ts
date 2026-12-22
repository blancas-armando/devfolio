import { describe, expect, it } from 'vitest';
import { toWords } from '../components/output/WrappedText.js';
import { usageFor } from '../views/screens/HelpScreen.js';
import { currencySymbol, formatChange, formatMoney } from './format.js';
import { findSimilarCommands, KNOWN_COMMANDS } from './fuzzy.js';
import { htmlToText } from './html.js';

describe('htmlToText', () => {
  it('keeps paragraphs apart and decodes entities', () => {
    expect(htmlToText('<p>Profit &amp; loss</p><p>Apple&#8217;s <b>sales</b></p>').split('\n').filter(Boolean))
      .toEqual(['Profit & loss', 'Apple’s sales']);
  });
});

describe('toWords', () => {
  it('splits text into words and marks bold and code', () => {
    expect(toWords('Now **$341.73**. Try `s AAPL`')).toEqual([
      [{ text: 'Now', style: undefined }],
      [{ text: '$341.73', style: 'bold' }, { text: '.', style: undefined }],
      [{ text: 'Try', style: undefined }],
      [{ text: 's', style: 'code' }],
      [{ text: 'AAPL', style: 'code' }],
    ]);
  });
});

describe('formatChange', () => {
  it('shows the sign, but never on zero', () => {
    expect([1.25, -4.32, -0.04, 0].map(change => formatChange(change))).toEqual(['+1.3%', '-4.3%', '0.0%', '0.0%']);
  });
});

describe('command help', () => {
  it('suggests the command that was misspelled', () => {
    expect(findSimilarCommands('sreen', KNOWN_COMMANDS)[0]).toBe('screen');
    expect(findSimilarCommands('qqqqqq', KNOWN_COMMANDS)).toEqual([]);
  });

  it('explains how to finish an incomplete command', () => {
    expect(usageFor('etf').join()).toContain('etf <SYM>');
  });
});

describe('unsafe text from the web', () => {
  it('cannot send commands to the terminal', () => {
    expect(htmlToText('Hi&#27;]52;c;cHduZWQ=&#7; there')).toBe('Hi]52;c;cHduZWQ= there');
  });

  it('ignores a character code that does not exist', () => {
    expect(htmlToText('Price &#9999999999;up')).toBe('Price up');
  });
});

describe('formatMoney', () => {
  it('uses the currency of the price', () => {
    expect(formatMoney(-0.63)).toBe('-$0.63');
    expect(formatMoney(1201, 'GBp')).toBe('1,201.00p');
    expect(currencySymbol('TWD')).toBe('NT$');
  });
});
