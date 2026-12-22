import { beforeEach, expect, it, vi } from 'vitest';
import { complete } from '../ai/client.js';
import { AIProviderError } from '../ai/errors.js';
import { clearCache, yahooFinance } from './market/client.js';
import { describeBreadth } from './brief.js';
import { getCompanyProfile } from './market.js';
import { getQuickTake } from './quicktake.js';
import { generateEarningsReport } from './earnings.js';
import { generateResearchReport } from './research.js';
import { explainMovement } from './why.js';

vi.mock('./sec.js', async importOriginal => ({
  ...await importOriginal<typeof import('./sec.js')>(),
  getRecentFilings: async () => [],
  getCompanyInfo: async () => null,
}));
vi.mock('../ai/client.js', () => ({ complete: vi.fn(), isAIAvailable: () => true }));

const promptSent = (): string => String(vi.mocked(complete).mock.calls[0][0].messages[0].content);

beforeEach(() => {
  clearCache();
  vi.mocked(complete).mockReset();
  vi.spyOn(yahooFinance, 'chart').mockResolvedValue({ meta: { gmtoffset: 0 }, quotes: [] } as never);
  vi.spyOn(yahooFinance, 'fundamentalsTimeSeries').mockResolvedValue([
    { date: new Date('2026-09-30'), netIncome: 1, operatingCashFlow: 3e12, capitalExpenditure: -1e12 },
  ] as never);
  vi.spyOn(yahooFinance, 'quote').mockResolvedValue([
    { symbol: '^GSPC', regularMarketPrice: 7000, regularMarketChangePercent: 0.9 },
    { symbol: 'XLK', regularMarketPrice: 200, regularMarketChangePercent: 1.8 },
  ] as never);
  vi.spyOn(yahooFinance, 'quoteSummary').mockResolvedValue({
    price: { symbol: 'TSM', regularMarketPrice: 345, currency: 'USD' },
    summaryProfile: { sector: 'Technology' },
    financialData: { financialCurrency: 'TWD' },
    earningsHistory: { history: [{ quarter: new Date('2026-09-30'), epsActual: 4.6, epsEstimate: 4.52, surprisePercent: 0.0167 }] },
  } as never);
});

it('tells the AI whether most stocks rose or fell', () => {
  const breadth = (advancing: number, declining: number) => describeBreadth({ advancing, declining, unchanged: 0, total: 50 });

  expect(breadth(31, 19)).toBe('Most stocks rose (31 up, 19 down, of 50 large companies)');
  expect(breadth(19, 31)).toContain('Most stocks fell');
  expect(breadth(25, 25)).toContain('evenly split');
});

it('explains a move when only the news fails', async () => {
  vi.spyOn(yahooFinance, 'search').mockRejectedValue(new Error('fetch failed'));
  vi.mocked(complete).mockResolvedValue({
    content: JSON.stringify({ headline: 'Up', explanation: 'Because', factors: [], newsContext: [] }),
  } as never);

  expect(await explainMovement('TSM')).toMatchObject({ headline: 'Up', currency: 'USD' });
});

it('compares a move with the sector and the market, and sends every headline', async () => {
  vi.spyOn(yahooFinance, 'search').mockResolvedValue({
    news: Array.from({ length: 10 }, (_, i) => ({ title: `Story ${i}`, publisher: 'A', providerPublishTime: new Date('2026-12-21') })),
  } as never);
  vi.mocked(complete).mockResolvedValue({
    content: JSON.stringify({ headline: 'Up', explanation: 'Because', factors: [], newsContext: [] }),
  } as never);
  await explainMovement('TSM');

  expect(promptSent()).toContain('Technology sector today: +1.80%');
  expect(promptSent()).toContain('S&P 500 today: +0.90%');
  expect(promptSent()).toContain('2026-12-21: Story 9');
});

it('gives the AI adjusted earnings as adjusted, free cash flow and the right currencies', async () => {
  vi.mocked(complete).mockResolvedValue({ content: 'not the JSON asked for' } as never);

  await expect(generateResearchReport('TSM')).rejects.toBeInstanceOf(AIProviderError);

  expect(promptSent()).toMatch(/adjusted EPS 4\.60 vs est 4\.52$/m);
  expect(promptSent()).toContain('Free Cash Flow: NT$2.00T');
  expect(promptSent()).toContain('CURRENT PRICE: $345.00');
});

it('never asks the AI for guidance from the company, which it only has analyst estimates for', async () => {
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('no SEC in tests'));
  vi.mocked(complete).mockResolvedValue({
    content: JSON.stringify({
      earningsSummary: 'A beat.', performanceTrend: 'Up.', estimatesAnalysis: 'Analysts expect growth.',
      keyTakeaways: [], outlook: 'Watch margins.', kpis: [],
    }),
  } as never);

  const report = await generateEarningsReport('TSM');

  expect(report).toMatchObject({ earningsSummary: 'A beat.', estimatesAnalysis: 'Analysts expect growth.' });
  expect(promptSent()).toContain('ANALYST ESTIMATES (not from the company');
  expect(promptSent()).not.toMatch(/"guidance|Initiated|guidance raised|raised guidance/i);
});

it('gives the AI the year-ago quarter, net income and adjusted earnings by their own names', async () => {
  vi.mocked(complete).mockResolvedValue({ content: 'not the JSON asked for' } as never);
  vi.spyOn(yahooFinance, 'fundamentalsTimeSeries').mockResolvedValue(
    ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31', '2025-09-30'].map((date, i) => ({ date: new Date(date), netIncome: -(i + 1) * 1e9 })) as never
  );

  await generateEarningsReport('TSM').catch(() => null);

  expect(promptSent()).toMatch(/A YEAR EARLIER.*\n\nQuarter ended Sep 2025:[^]*Net Income: -NT\$5\.00B/);
  expect(promptSent()).toContain('Adjusted EPS: $4.60 vs Est $4.52 (In-line)');
});

it('says why there is no quick take', async () => {
  vi.mocked(complete).mockRejectedValue(new AIProviderError('Groq rejected this API key.'));
  const profile = await getCompanyProfile('TSM');

  expect(await getQuickTake(profile!)).toEqual({ quickTake: null, aiError: 'Groq rejected this API key.' });
});

it('gives up on a slow quick take, so the stock still shows', async () => {
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(new DOMException('', 'TimeoutError')));
  vi.mocked(complete).mockImplementation(async ({ signal }) => {
    signal?.throwIfAborted();
    return new Promise(() => {}); // An answer that never comes
  });
  const profile = await getCompanyProfile('TSM');

  expect(await getQuickTake(profile!)).toEqual({ quickTake: null, aiError: expect.stringContaining('took too long') });
});
