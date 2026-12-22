import { beforeEach, expect, it, vi } from 'vitest';
import { complete } from '../ai/client.js';
import { AIProviderError } from '../ai/errors.js';
import { clearCache, yahooFinance } from './market/client.js';
import { describeBreadth } from './brief.js';
import { getCompanyProfile } from './market.js';
import { getQuickTake } from './quicktake.js';
import { generateResearchReport } from './research.js';
import { explainMovement } from './why.js';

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

it('gives the AI surprises in percent, free cash flow and the right currencies', async () => {
  vi.mocked(complete).mockResolvedValue({ content: 'not the JSON asked for' } as never);

  await expect(generateResearchReport('TSM')).rejects.toBeInstanceOf(AIProviderError);

  expect(promptSent()).toContain('(+1.67% surprise)');
  expect(promptSent()).toContain('Free Cash Flow: NT$2.00T');
  expect(promptSent()).toContain('CURRENT PRICE: $345.00');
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
