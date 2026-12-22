import { afterEach, expect, it, vi } from 'vitest';
import { closeDb } from '../db/index.js';
import { readLatestFiling } from './filingText.js';
import { getFilingText, getRecentFilings, type SECFiling } from './sec.js';

vi.mock('./sec.js');

afterEach(closeDb);

const filing = (symbol: string): SECFiling => ({
  accessionNumber: `${symbol}-1`, form: '10-Q', filingDate: '2026-12-18', reportDate: '2026-11-26', description: '',
  primaryDocument: 'form10-q.htm', fileUrl: `https://www.sec.gov/${symbol}/form10-q.htm`, size: 1,
});
const filler = 'We make chips in several countries and sell them to many customers. '.repeat(20);

it('finds passages in the right company, and downloads a filing only once', async () => {
  vi.mocked(getRecentFilings).mockImplementation(async symbol => [filing(symbol)]);
  vi.mocked(getFilingText).mockImplementation(async ({ accessionNumber }) => `${filler} Demand at ${accessionNumber} rose. ${filler}`);

  expect((await readLatestFiling('MU', 'demand'))?.passages[0].text).toContain('Demand at MU-1 rose');
  expect((await readLatestFiling('KO', 'demand'))?.passages[0].text).toContain('Demand at KO-1 rose');
  expect(await readLatestFiling('MU', 'demand')).toMatchObject({ form: '10-Q', filed: '2026-12-18', periodEnded: '2026-11-26' });
  expect((await readLatestFiling('MU', 'submarine'))?.passages).toEqual([]);
  expect(getFilingText).toHaveBeenCalledTimes(2);

  vi.mocked(getRecentFilings).mockResolvedValue([]);
  expect(await readLatestFiling('7203.T', 'demand')).toBeNull();
});
