/**
 * Comps Service
 * A company next to similar ones, to judge whether its price is high or low
 */

import { getCompanyProfile, getQuote, type CompanyProfile } from './market.js';
import { yahooFinance } from './market/client.js';
import { majorCurrency } from '../utils/format.js';

/** Six peers fit on one screen and are enough for a middle value that one odd company can't move much */
const PEER_COUNT = 6;

/** Smaller companies trade on other things than their results, so they say little about a big one */
const SMALL_COMPANY = 1e9;

const INDUSTRY_URL = 'https://query1.finance.yahoo.com/v1/finance/industries/';

export interface Comps {
  target: CompanyProfile;
  /** Largest first */
  peers: CompanyProfile[];
  /** Whether the user named the peers, or the app chose them from the same industry */
  isOwnChoice: boolean;
}

type IndustryCompany = { symbol: string; name?: string; marketCap?: { raw?: number } };

async function getIndustryCompanies(industryKey: string): Promise<IndustryCompany[]> {
  // The library knows how to sign requests, but has no function for industries
  const client = yahooFinance as unknown as {
    _fetch: (url: string, query: object, options: object, format: 'json', needsCrumb: boolean) =>
      Promise<{ data?: { topCompanies?: IndustryCompany[] } }>;
  };
  const query = { formatted: 'false', lang: 'en-US', region: 'US' };
  const { data } = await client._fetch(INDUSTRY_URL + encodeURIComponent(industryKey), query, {}, 'json', true);
  return data?.topCompanies ?? [];
}

/** The industry list is in dollars */
async function getMarketCapInDollars({ marketCap, currency }: CompanyProfile): Promise<number | null> {
  const unit = majorCurrency(currency);
  if (marketCap === null || unit === 'USD') return marketCap;
  const rate = await getQuote(`${unit}USD=X`);
  return rate && marketCap * rate.price;
}

/** The companies nearest in size, counting ten times bigger as being as far away as ten times smaller */
export function nearestInSize(companies: IndustryCompany[], target: { symbol: string; name: string }, marketCap: number): string[] {
  const seen = new Set([target.name]);
  const smallest = Math.min(SMALL_COMPANY, marketCap / 10);
  const distance = (company: IndustryCompany): number => Math.abs(Math.log((company.marketCap?.raw ?? 0) / marketCap));

  return companies
    .filter(({ symbol, name = symbol, marketCap: size }) => {
      // Two share classes, like GOOG and GOOGL, are one company
      if (!size?.raw || size.raw < smallest || symbol === target.symbol || seen.has(name)) return false;
      seen.add(name);
      return true;
    })
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, PEER_COUNT)
    .map(({ symbol }) => symbol);
}

async function findPeers(target: CompanyProfile): Promise<string[]> {
  if (!target.industryKey) return [];
  const [companies, marketCap] = await Promise.all([getIndustryCompanies(target.industryKey), getMarketCapInDollars(target)]);
  return marketCap ? nearestInSize(companies, target, marketCap) : [];
}

/** Null when there is no such company. Peers that can't be loaded are left out, unless the user asked for them. */
export async function getComps(symbol: string, ownPeers: string[] = []): Promise<Comps | null> {
  const target = await getCompanyProfile(symbol);
  if (!target) return null;

  const isOwnChoice = ownPeers.length > 0;
  const symbols = isOwnChoice ? ownPeers : await findPeers(target);
  const loaded = isOwnChoice
    ? await Promise.all(symbols.map(peer => getCompanyProfile(peer)))
    : await Promise.all(symbols.map(peer => getCompanyProfile(peer).catch(() => null)));

  const peers = loaded.filter(peer => peer !== null).sort((a, b) => (b.marketCap ?? 0) - (a.marketCap ?? 0));
  return { target, peers, isOwnChoice };
}

/** The middle value, which one odd company can't pull away like an average */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
