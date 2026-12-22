import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { closeDb, describeDatabaseError, getDb } from './index.js';
import { getCachedQuotes } from './quoteCache.js';

let dataDir: string;

beforeEach(() => {
  const home = mkdtempSync(join(tmpdir(), 'devfolio-home-'));
  vi.stubEnv('HOME', home);
  dataDir = join(home, '.devfolio');
});

afterEach(() => {
  closeDb();
  vi.unstubAllEnvs();
});

const modeOf = (path: string): number => statSync(path).mode & 0o777;

function openError(): unknown {
  try {
    getDb();
  } catch (error) {
    return error;
  }
  throw new Error('The database opened');
}

it('keeps a new database private', () => {
  getDb();
  expect(modeOf(dataDir)).toBe(0o700);
  for (const file of ['data.db', 'data.db-wal', 'data.db-shm']) {
    expect(modeOf(join(dataDir, file))).toBe(0o600);
  }
});

it('makes the files of an older version private', () => {
  mkdirSync(dataDir);
  writeFileSync(join(dataDir, 'data.db'), '');
  chmodSync(dataDir, 0o755);
  chmodSync(join(dataDir, 'data.db'), 0o644);

  getDb();
  expect(modeOf(dataDir)).toBe(0o700);
  expect(modeOf(join(dataDir, 'data.db'))).toBe(0o600);
  expect(modeOf(join(dataDir, 'data.db-wal'))).toBe(0o600);
});

it('names a damaged database and leaves it alone', () => {
  const garbage = 'This is not a database. '.repeat(100);
  mkdirSync(dataDir);
  writeFileSync(join(dataDir, 'data.db'), garbage);

  expect(describeDatabaseError(openError())).toContain(`damaged: ${join(dataDir, 'data.db')}`);
  expect(readFileSync(join(dataDir, 'data.db'), 'utf-8')).toBe(garbage);
});

it('names a database that cannot be opened', () => {
  mkdirSync(join(dataDir, 'data.db'), { recursive: true });
  expect(describeDatabaseError(openError())).toContain("can't be written");
});

it('leaves other errors alone', () => {
  expect(describeDatabaseError(new Error('fetch failed'))).toBeNull();
});

it('skips a damaged saved price', () => {
  const save = getDb().prepare('INSERT INTO quote_cache (symbol, data) VALUES (?, ?)');
  save.run('AAPL', '{"symbol":"AAPL","price":200}');
  save.run('MSFT', '{"symbol":');
  save.run('NVDA', 'null');
  expect(getCachedQuotes(['AAPL', 'MSFT', 'NVDA']).map(quote => quote.symbol)).toEqual(['AAPL']);
});
