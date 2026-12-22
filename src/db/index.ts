import Database from 'better-sqlite3';
import { homedir } from 'os';
import { join } from 'path';
import { chmodSync, closeSync, existsSync, mkdirSync, openSync } from 'fs';
import { initializeSchema } from './schema.js';

let db: Database.Database | null = null;

const getDbPath = (): string => join(homedir(), '.devfolio', 'data.db');

/** Some disks have no file permissions; if the file really can't be used, opening it says so */
function makePrivate(path: string, mode: number): void {
  try {
    chmodSync(path, mode);
  } catch { /* see above */ }
}

/** Create ~/.devfolio if needed. Only its owner may look inside, also when an older version made it. */
export function ensureDataDir(): string {
  const dataDir = join(homedir(), '.devfolio');
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  makePrivate(dataDir, 0o700);
  return dataDir;
}

export function getDb(): Database.Database {
  if (db) return db;

  ensureDataDir();
  const dbPath = getDbPath();
  // SQLite would let others read a new file, and gives its -wal and -shm files the same permissions
  if (!existsSync(dbPath)) closeSync(openSync(dbPath, 'a', 0o600));
  for (const path of [dbPath, `${dbPath}-wal`, `${dbPath}-shm`]) {
    if (existsSync(path)) makePrivate(path, 0o600);
  }

  const opened = new Database(dbPath);
  try {
    // Enable WAL mode for better performance
    opened.pragma('journal_mode = WAL');
    initializeSchema(opened);
  } catch (error) {
    opened.close();
    throw error;
  }

  db = opened;
  return db;
}

export function closeDb() {
  if (db) {
    db.close();
    db = null;
  }
}

/** What is wrong with the database file and what to do, or null when the error is about something else */
export function describeDatabaseError(error: unknown): string | null {
  const { code } = error as { code?: unknown };
  const path = getDbPath();

  // File system errors only count when they are about our own folder
  const isFileError = error instanceof Error && 'path' in error && String(error.path).startsWith(join(homedir(), '.devfolio'));
  if (!(error instanceof Database.SqliteError) && !isFileError) return null;

  if (/^SQLITE_(CORRUPT|NOTADB)/.test(String(code))) {
    return `Your saved data can't be read because this file is damaged: ${path}. Quit, move the file somewhere safe, then start again with an empty one.`;
  }
  if (/^SQLITE_(READONLY|CANTOPEN|PERM)|^(EACCES|EPERM|EROFS)$/.test(String(code))) {
    return `Your data can't be saved because this file can't be written: ${path}. Check that you own the file and its folder and that the disk isn't read-only.`;
  }
  if (/^(SQLITE_FULL|ENOSPC)$/.test(String(code))) {
    return `Your data can't be saved because the disk is full: ${path}. Free some space and try again.`;
  }
  return `Your saved data can't be used: ${path} (${(error as Error).message}). Quit other DevFolio windows and try again.`;
}
