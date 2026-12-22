/**
 * SEC EDGAR API Integration
 * Free, official SEC data for company filings
 *
 * API Docs: https://www.sec.gov/search-filings/edgar-application-programming-interfaces
 */

import { htmlToText } from '../utils/html.js';
import { complete } from '../ai/client.js';
import { extractJson } from '../ai/json.js';
import { buildFilingSummaryPrompt } from '../ai/promptLibrary.js';
import { loggers } from '../utils/logger.js';
import { version } from '../version.js';

const log = loggers.sec;

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface SECFiling {
  accessionNumber: string;
  filingDate: string;
  reportDate: string;
  form: string;
  description: string;
  primaryDocument: string;
  fileUrl: string;
  size: number;
  /** What an 8-K is about, as numbers in FORM_8K_ITEMS */
  items?: string[];
}

export interface CompanyInfo {
  cik: string;
  name: string;
  ticker: string;
  sicDescription: string;
  fiscalYearEnd: string;
  stateOfIncorporation: string;
}

export interface FilingSection {
  title: string;
  content: string;
}

// SEC requires a User-Agent header
const SEC_USER_AGENT = `DevFolio/${version} (contact@devfolio.app)`;
const SEC_BASE_URL = 'https://data.sec.gov';

export const SEC_OUTAGE = "SEC filings aren't available right now. Check your connection and try again in a minute.";

/** Fails when the SEC can't be reached, so an outage never looks like a company without filings */
async function fetchFromSEC<T>(url: string): Promise<T> {
  try {
    const response = await fetch(url, { headers: { 'User-Agent': SEC_USER_AGENT } });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json() as T;
  } catch (error) {
    log('fetchFromSEC').error(`Failed to fetch ${url}`, error);
    throw new Error(SEC_OUTAGE);
  }
}

// Cache for CIK lookups
const cikCache = new Map<string, string>();

// ═══════════════════════════════════════════════════════════════════════════
// CIK Lookup (Ticker to CIK mapping)
// ═══════════════════════════════════════════════════════════════════════════

/** Null when the SEC doesn't know the symbol, as for companies listed only abroad */
export async function getCIK(ticker: string): Promise<string | null> {
  const upperTicker = ticker.toUpperCase();

  // Check cache
  if (cikCache.has(upperTicker)) {
    return cikCache.get(upperTicker)!;
  }

  const companies = await fetchFromSEC<Record<string, { cik_str: number; ticker: string }>>(
    'https://www.sec.gov/files/company_tickers.json'
  );
  const company = Object.values(companies).find(({ ticker }) => ticker === upperTicker);
  if (!company) return null;

  const cik = String(company.cik_str).padStart(10, '0');
  cikCache.set(upperTicker, cik);
  return cik;
}

// ═══════════════════════════════════════════════════════════════════════════
// Company Info
// ═══════════════════════════════════════════════════════════════════════════

export async function getCompanyInfo(ticker: string): Promise<CompanyInfo | null> {
  const cik = await getCIK(ticker);
  if (!cik) return null;

  const data = await fetchFromSEC<{
    cik: string;
    name: string;
    sicDescription?: string;
    fiscalYearEnd?: string;
    stateOfIncorporation?: string;
  }>(`${SEC_BASE_URL}/submissions/CIK${cik}.json`);

  return {
    cik: data.cik,
    name: data.name,
    ticker: ticker.toUpperCase(),
    sicDescription: data.sicDescription ?? 'N/A',
    fiscalYearEnd: data.fiscalYearEnd ?? 'N/A',
    stateOfIncorporation: data.stateOfIncorporation ?? 'N/A',
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Recent Filings
// ═══════════════════════════════════════════════════════════════════════════

/** Yearly, quarterly and event reports; foreign companies file 20-F and 6-K instead */
const REPORT_FORMS = ['10-K', '10-Q', '8-K', '20-F', '6-K'];

export async function getRecentFilings(
  ticker: string,
  formTypes: string[] = REPORT_FORMS,
  limit: number = 10
): Promise<SECFiling[]> {
  const cik = await getCIK(ticker);
  if (!cik) return [];

  const data = await fetchFromSEC<{
    filings: {
      recent: {
        accessionNumber: string[];
        filingDate: string[];
        reportDate: string[];
        form: string[];
        items: string[];
        primaryDocument: string[];
        primaryDocDescription: string[];
        size: number[];
      };
    };
  }>(`${SEC_BASE_URL}/submissions/CIK${cik}.json`);

  const recent = data.filings.recent;
  const filings: SECFiling[] = [];

  for (let i = 0; i < recent.accessionNumber.length && filings.length < limit; i++) {
    const form = recent.form[i];
    if (!formTypes.includes(form)) continue;

    const accessionNumber = recent.accessionNumber[i];
    const folder = `${cik.replace(/^0+/, '')}/${accessionNumber.replace(/-/g, '')}`;

    filings.push({
      accessionNumber,
      filingDate: recent.filingDate[i],
      reportDate: recent.reportDate[i] || recent.filingDate[i],
      form,
      description: recent.primaryDocDescription[i] || form,
      primaryDocument: recent.primaryDocument[i],
      fileUrl: `https://www.sec.gov/Archives/edgar/data/${folder}/${recent.primaryDocument[i]}`,
      size: recent.size[i],
      items: recent.items[i] ? recent.items[i].split(',') : undefined,
    });
  }

  return filings;
}

// ═══════════════════════════════════════════════════════════════════════════
// Filing Content (Simplified extraction)
// ═══════════════════════════════════════════════════════════════════════════

export async function getFilingText(filing: SECFiling, maxChars: number = 50000): Promise<string | null> {
  try {
    // Try to get the .txt version which is easier to parse
    const txtUrl = filing.fileUrl.replace(/\.[^.]+$/, '.txt');

    const response = await fetch(txtUrl, {
      headers: { 'User-Agent': SEC_USER_AGENT },
    });

    if (!response.ok) {
      // Fall back to original URL
      const altResponse = await fetch(filing.fileUrl, {
        headers: { 'User-Agent': SEC_USER_AGENT },
      });
      if (!altResponse.ok) return null;
      const text = await altResponse.text();
      return htmlToText(text).substring(0, maxChars);
    }

    const text = await response.text();
    return htmlToText(text).substring(0, maxChars);
  } catch (error) {
    log('getFilingText').error('Failed to fetch filing text', error, { url: filing.fileUrl });
    return null;
  }
}

// ═══════════════════════════════════════════════════════════════════════════
// Key Sections Extraction (for 10-K/10-Q)
// ═══════════════════════════════════════════════════════════════════════════

const SECTION_PATTERNS: Record<string, RegExp[]> = {
  'Business Overview': [
    /Item\s*1[.\s]*Business/i,
    /PART\s*I[\s\S]*?Item\s*1/i,
  ],
  'Risk Factors': [
    /Item\s*1A[.\s]*Risk\s*Factors/i,
    /RISK\s*FACTORS/i,
  ],
  'MD&A': [
    /Item\s*7[.\s]*Management(?:['’]|&rsquo;)?s?\s*Discussion/i,
    /Management(?:['’]|&rsquo;)?s?\s*Discussion\s*and\s*Analysis/i,
  ],
  'Financial Condition': [
    /Liquidity\s*and\s*Capital\s*Resources/i,
    /Financial\s*Condition/i,
  ],
  'Recent Developments': [
    /Recent\s*Developments/i,
    /Item\s*8-K/i,
  ],
};

export function extractKeySections(text: string): FilingSection[] {
  const sections: FilingSection[] = [];

  for (const [title, patterns] of Object.entries(SECTION_PATTERNS)) {
    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match.index !== undefined) {
        // Extract ~2000 chars after the section header
        const start = match.index;
        const content = text.substring(start, start + 2500);

        sections.push({
          title,
          content: content.substring(0, 2000) + '...',
        });
        break;
      }
    }
  }

  return sections;
}

// ═══════════════════════════════════════════════════════════════════════════
// 8-K Event Types
// ═══════════════════════════════════════════════════════════════════════════

export const FORM_8K_ITEMS: Record<string, string> = {
  '1.01': 'Entry into Material Agreement',
  '1.02': 'Termination of Material Agreement',
  '1.03': 'Bankruptcy or Receivership',
  '2.01': 'Completion of Acquisition/Disposition',
  '2.02': 'Results of Operations (Earnings)',
  '2.03': 'Creation of Obligation',
  '2.04': 'Triggering Events (Acceleration)',
  '2.05': 'Costs for Exit/Disposal',
  '2.06': 'Material Impairments',
  '3.01': 'Delisting/Transfer',
  '3.02': 'Unregistered Sales of Equity',
  '3.03': 'Material Modification of Rights',
  '4.01': 'Changes in Certifying Accountant',
  '4.02': 'Non-Reliance on Financial Statements',
  '5.01': 'Changes in Control',
  '5.02': 'Director/Officer Changes',
  '5.03': 'Amendments to Articles/Bylaws',
  '5.07': 'Shareholder Vote Results',
  '7.01': 'Regulation FD Disclosure',
  '8.01': 'Other Events',
  '9.01': 'Financial Statements/Exhibits',
};

// ═══════════════════════════════════════════════════════════════════════════
// AI Filing Summary
// ═══════════════════════════════════════════════════════════════════════════

export type FilingSentiment = 'positive' | 'negative' | 'neutral' | 'mixed';

export interface FilingSummary {
  symbol: string;
  form: string;
  filingDate: string;
  fileUrl: string;

  // AI-generated content
  summary: string;
  keyPoints: string[];
  sentiment: FilingSentiment;
  sentimentReason: string;
  materialEvents?: string[];  // For 8-K filings

  generatedAt: Date;
}

interface FilingSummaryResponse {
  summary: string;
  keyPoints: string[];
  sentiment: FilingSentiment;
  sentimentReason: string;
  materialEvents?: string[];
}

function isFilingSummaryResponse(obj: unknown): obj is FilingSummaryResponse {
  if (typeof obj !== 'object' || obj === null) return false;
  const o = obj as Record<string, unknown>;
  return (
    typeof o.summary === 'string' &&
    Array.isArray(o.keyPoints) &&
    (o.sentiment === 'positive' || o.sentiment === 'negative' || o.sentiment === 'neutral' || o.sentiment === 'mixed') &&
    typeof o.sentimentReason === 'string'
  );
}

export async function generateFilingSummary(
  filing: SECFiling,
  symbol: string
): Promise<FilingSummary | null> {
  // Fetch filing text
  const text = await getFilingText(filing, 60000);
  if (!text) return null;

  // Build filing content (truncated to fit context)
  const filingContent = text.slice(0, 40000);

  const prompt = buildFilingSummaryPrompt(
    symbol.toUpperCase(),
    filing.form,
    filing.filingDate,
    filingContent
  );

  try {
    const response = await complete(
      {
        messages: [{ role: 'user', content: prompt }],
        maxTokens: 1500,
        temperature: 0.3,
      },
      'filing'
    );

    if (!response.content) return null;

    const result = extractJson<FilingSummaryResponse>(response.content, isFilingSummaryResponse);
    if (!result.success || !result.data) return null;

    return {
      symbol: symbol.toUpperCase(),
      form: filing.form,
      filingDate: filing.filingDate,
      fileUrl: filing.fileUrl,

      summary: result.data.summary,
      keyPoints: result.data.keyPoints,
      sentiment: result.data.sentiment,
      sentimentReason: result.data.sentimentReason,
      materialEvents: result.data.materialEvents,

      generatedAt: new Date(),
    };
  } catch (error) {
    log('generateFilingSummary', symbol).error('Failed to generate filing summary', error);
    return null;
  }
}
