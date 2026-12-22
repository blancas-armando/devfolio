import { afterEach, expect, it, vi } from 'vitest';
import { extractKeySections, getRecentFilings } from './sec.js';

afterEach(() => vi.unstubAllGlobals());

const COMPANIES = { 0: { cik_str: 320193, ticker: 'AAPL' }, 1: { cik_str: 1046179, ticker: 'TSM' } };

function secAnswers(form: string, items: string) {
  const recent = {
    accessionNumber: ['0000320193-26-000001'], filingDate: ['2026-10-29'], reportDate: ['2026-10-29'], form: [form],
    items: [items], primaryDocument: ['report.htm'], primaryDocDescription: [form], size: [1],
  };
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(url.includes('company_tickers') ? COMPANIES : { filings: { recent } })
  );
}

it('reports an outage instead of a company without filings', async () => {
  vi.stubGlobal('fetch', async () => new Response('', { status: 503 }));

  await expect(getRecentFilings('AAPL')).rejects.toThrow("SEC filings aren't available right now");
});

it('lists what an 8-K is about, and the reports of foreign companies', async () => {
  secAnswers('8-K', '2.02,9.01');
  expect((await getRecentFilings('AAPL'))[0].items).toEqual(['2.02', '9.01']);

  secAnswers('20-F', '');
  expect((await getRecentFilings('TSM'))[0]).toMatchObject({ form: '20-F', items: undefined });
});

it('has no filings for a symbol the SEC does not know', async () => {
  secAnswers('8-K', '');
  expect(await getRecentFilings('HSBA.L')).toEqual([]);
});

it('finds the discussion section with a curly apostrophe', () => {
  const [section] = extractKeySections('Item 7. Management’s Discussion and Analysis of results');
  expect(section.title).toBe('MD&A');
});
