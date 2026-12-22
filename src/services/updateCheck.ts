/**
 * Update Check
 * Asks npm once a day whether there is a newer version. Sends nothing about the user.
 */

import { readUpdateCheck, saveUpdateCheck } from '../db/config.js';

const LATEST_URL = 'https://registry.npmjs.org/devfolio-cli/latest';
const DAY_MS = 24 * 60 * 60 * 1000;
const TIMEOUT_MS = 10_000;

/** A finished release like 1.10.0: no prerelease, and nothing else a server could make us print */
const RELEASE = /^\d+\.\d+\.\d+$/;

function isNewer(latest: string, current: string): boolean {
  if (!RELEASE.test(latest)) return false;
  const [currentRelease, prerelease] = current.split('-');
  // "numeric" puts 1.10 after 1.9
  const order = latest.localeCompare(currentRelease, 'en', { numeric: true });
  return order > 0 || (order === 0 && prerelease !== undefined);
}

async function fetchLatest(): Promise<string> {
  const response = await fetch(LATEST_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { version } = await response.json() as { version?: unknown };
  return String(version);
}

/** The version to update to, or null when there is none or it can't be found out */
export async function findNewVersion(current: string): Promise<string | null> {
  if (process.env.NO_UPDATE_NOTIFIER || process.env.CI) return null;

  try {
    const known = readUpdateCheck();
    if (!known) return null;

    let { latest } = known;
    if (Math.abs(Date.now() - known.checkedAt) >= DAY_MS) {
      const checkedAt = Date.now();
      // Saved before asking, so a failure also waits a day
      saveUpdateCheck({ checkedAt, latest });
      latest = await fetchLatest();
      saveUpdateCheck({ checkedAt, latest });
    }
    return isNewer(latest, current) ? latest : null;
  } catch {
    return null;
  }
}
