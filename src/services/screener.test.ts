import { expect, it, vi } from 'vitest';

const { quote, quoteSummary } = vi.hoisted(() => ({ quote: vi.fn(), quoteSummary: vi.fn() }));
vi.mock('./market/client.js', async original => ({ ...await original<object>(), yahooFinance: { quote, quoteSummary } }));

import { runScreener } from './screener.js';

it('shows the yearly dividend, not the one Yahoo adds up wrongly', async () => {
  quoteSummary.mockResolvedValue({ topHoldings: { holdings: [{ symbol: 'HD' }] } });
  quote.mockResolvedValue([
    { symbol: 'HD', regularMarketPrice: 330, marketCap: 3e11, dividendYield: 2.82, trailingAnnualDividendYield: 0.0071 },
  ]);
  const { results } = (await runScreener('dividend'))!;
  expect(results[0].dividendYield).toBeCloseTo(0.0282);
});
