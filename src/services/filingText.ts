/**
 * Downloads filings once and finds the passages about a topic
 */

import { getDb } from '../db/index.js';
import { getFilingId, previewAround, processAndStoreFiling, searchFTS } from './rag/index.js';
import { getFilingText, getRecentFilings, type SECFiling } from './sec.js';

/** Reports on the whole company; 8-K and 6-K only cover one event */
const FULL_REPORTS = ['10-K', '10-Q', '20-F', '40-F'];

/** Short enough for free AI plans, which allow few tokens per minute */
const MAX_PASSAGES = 4;
const PASSAGE_CHARS = 900;

export interface FilingPassages {
  form: string;
  filed: string;
  periodEnded: string;
  url: string;
  passages: Array<{ section: string; text: string }>;
}

/** Keep a filing's full text for searching and return its id, or null when it can't be downloaded */
export async function storeFiling(symbol: string, filing: SECFiling): Promise<number | null> {
  const stored = getFilingId(filing.accessionNumber);
  if (stored !== null) return stored;

  const text = await getFilingText(filing, Infinity);
  if (!text) return null;

  // Earlier versions saved the same filing under its file name
  getDb().prepare('DELETE FROM sec_filings WHERE file_url = ?').run(filing.fileUrl);
  const { form, filingDate, accessionNumber, fileUrl } = filing;
  return processAndStoreFiling({ symbol, form, filingDate, accessionNumber, fileUrl }, text).filingId;
}

/** What the latest report says about a topic; null when the company files no reports with the SEC */
export async function readLatestFiling(symbol: string, topic: string, form?: string): Promise<FilingPassages | null> {
  const [filing] = await getRecentFilings(symbol, form ? [form] : FULL_REPORTS, 1);
  if (!filing) return null;

  const filingId = await storeFiling(symbol, filing);
  if (filingId === null) throw new Error(`The ${filing.form} of ${symbol} could not be downloaded`);

  return {
    form: filing.form,
    filed: filing.filingDate,
    periodEnded: filing.reportDate,
    url: filing.fileUrl,
    passages: searchFTS(topic, { filingId, limit: MAX_PASSAGES }).map(({ sectionName, content }) => ({
      section: sectionName,
      text: previewAround(content, topic, PASSAGE_CHARS),
    })),
  };
}
