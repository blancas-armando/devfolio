import React from 'react';
import { describe, expect, it } from 'vitest';
import type { NewsArticle } from '../../services/market.js';
import { renderAt } from '../../test/renderAt.js';
import type { SECFiling } from '../../services/sec.js';
import { ArticleView } from './Article.js';
import { FilingsListView } from './FilingsList.js';
import { NewsFeed } from './NewsFeed.js';

// Would set the window title; the text around it must stay
const HOSTILE = 'Stocks\u001b]0;gotcha\u0007 rise';

describe('text from the web', () => {
  it('reaches the screen without terminal codes', () => {
    const article: NewsArticle = { title: HOSTILE, publisher: HOSTILE, link: 'https://example.com', publishedAt: new Date(), symbols: [] };
    const feed = renderAt(80, <NewsFeed articles={[article]} />).lastFrame();
    const page = renderAt(80, <ArticleView article={{ title: HOSTILE, content: '', textContent: HOSTILE, excerpt: '', byline: HOSTILE, siteName: '' }} />).lastFrame();
    for (const frame of [feed, page]) {
      expect(frame).toContain('Stocks');
      expect(frame).not.toMatch(/\u001b\]|\u0007/);
    }
  });
});

it('does not guess whether a headline is good or bad', () => {
  const article: NewsArticle = { title: 'Visa Advances While Market Declines', publisher: 'Zacks', link: '', publishedAt: new Date(), symbols: ['V'] };
  expect(renderAt(80, <NewsFeed articles={[article]} />).lastFrame()).toMatch(/│ \[1\] {2}Visa Advances/);
});

describe('FilingsListView', () => {
  const filing: SECFiling = { accessionNumber: '1', filingDate: '2026-10-29', reportDate: '', form: '8-K', description: '8-K', primaryDocument: '', fileUrl: '', size: 123456 };

  it('says what an 8-K was about, without breaking its row', () => {
    const filings = [
      { ...filing, items: ['2.02', '7.01', '9.01'] },
      { ...filing, accessionNumber: '2', items: ['9.01'] },
    ];
    const frame = renderAt(80, <FilingsListView symbol="AAPL" filings={filings} />).lastFrame();
    expect(frame).toMatch(/1\.  8-K     2026-10-29  123KB   Results of Operations \(Earnings\), Reg/);
    expect(frame).toMatch(/2\.  8-K     2026-10-29  123KB   Company news/);
  });
});
