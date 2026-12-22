import { afterEach, expect, it, vi } from 'vitest';
import { getQuoteSummary } from './quoteSummary.js';

afterEach(() => vi.unstubAllGlobals());

it('keeps the answer when an old analyst rating has a word the library does not know', async () => {
  const history = [{ epochGradeDate: 1765152000, firm: 'Bank', toGrade: 'Buy', fromGrade: 'Buy', action: 'main', priceTargetAction: 'Removes' }];
  const answer = { quoteSummary: { result: [{ upgradeDowngradeHistory: { history, maxAge: 1 } }], error: null } };
  vi.stubGlobal('fetch', async (url: string | URL) => {
    if (String(url).includes('getcrumb')) return new Response('crumb');
    if (String(url).includes('quoteSummary')) return Response.json(answer);
    return new Response('', { headers: { 'set-cookie': 'A3=x; Domain=.yahoo.com; Path=/; Max-Age=3600' } });
  });

  const { upgradeDowngradeHistory } = await getQuoteSummary('MSFT', ['upgradeDowngradeHistory']);
  expect(upgradeDowngradeHistory?.history[0]).toMatchObject({ firm: 'Bank', epochGradeDate: new Date(1765152000 * 1000) });
});
