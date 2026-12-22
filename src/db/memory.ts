/**
 * Conversational Memory Service
 * Manages chat sessions, messages, and discussed symbols
 */

import { getDb } from './index.js';
import { fromDbTime } from './time.js';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface ChatSession {
  id: number;
  startedAt: Date;
  lastActiveAt: Date;
  contextSummary: string | null;
}

export interface ChatMessage {
  id: number;
  sessionId: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  toolCalls: string | null;
  toolResults: string | null;
  createdAt: Date;
}

export interface ConversationSymbol {
  id: number;
  sessionId: number;
  symbol: string;
  mentionedAt: Date;
  context: string | null;
}

// ═══════════════════════════════════════════════════════════════════════════
// Session Management
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Create a new chat session
 */
export function createSession(): ChatSession {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO chat_sessions (started_at, last_active_at)
    VALUES (datetime('now'), datetime('now'))
  `).run();

  return {
    id: result.lastInsertRowid as number,
    startedAt: new Date(),
    lastActiveAt: new Date(),
    contextSummary: null,
  };
}

/**
 * Get the most recent active session, or create one if none exists
 * Sessions older than 24 hours are considered stale
 */
export function getOrCreateSession(): ChatSession {
  const db = getDb();

  // Look for a recent session (within 24 hours)
  const row = db.prepare(`
    SELECT id, started_at, last_active_at, context_summary
    FROM chat_sessions
    WHERE last_active_at > datetime('now', '-24 hours')
    ORDER BY last_active_at DESC
    LIMIT 1
  `).get() as {
    id: number;
    started_at: string;
    last_active_at: string;
    context_summary: string | null;
  } | undefined;

  if (row) {
    return {
      id: row.id,
      startedAt: fromDbTime(row.started_at),
      lastActiveAt: fromDbTime(row.last_active_at),
      contextSummary: row.context_summary,
    };
  }

  return createSession();
}

/**
 * Update session's last active time
 */
export function touchSession(sessionId: number): void {
  const db = getDb();
  db.prepare(`
    UPDATE chat_sessions
    SET last_active_at = datetime('now')
    WHERE id = ?
  `).run(sessionId);
}

/**
 * Update session's context summary
 */
export function updateSessionSummary(sessionId: number, summary: string): void {
  const db = getDb();
  db.prepare(`
    UPDATE chat_sessions
    SET context_summary = ?, last_active_at = datetime('now')
    WHERE id = ?
  `).run(summary, sessionId);
}

/**
 * Get session by ID
 */
export function getSession(sessionId: number): ChatSession | null {
  const db = getDb();
  const row = db.prepare(`
    SELECT id, started_at, last_active_at, context_summary
    FROM chat_sessions
    WHERE id = ?
  `).get(sessionId) as {
    id: number;
    started_at: string;
    last_active_at: string;
    context_summary: string | null;
  } | undefined;

  if (!row) return null;

  return {
    id: row.id,
    startedAt: fromDbTime(row.started_at),
    lastActiveAt: fromDbTime(row.last_active_at),
    contextSummary: row.context_summary,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Message Management
// ═══════════════════════════════════════════════════════════════════════════

interface MessageRow {
  id: number;
  session_id: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  tool_calls: string | null;
  tool_results: string | null;
  created_at: string;
}

function toMessage(row: MessageRow): ChatMessage {
  return {
    id: row.id,
    sessionId: row.session_id,
    role: row.role,
    content: row.content,
    toolCalls: row.tool_calls,
    toolResults: row.tool_results,
    createdAt: fromDbTime(row.created_at),
  };
}

/**
 * Add a message to a session
 */
export function addMessage(
  sessionId: number,
  role: 'user' | 'assistant' | 'system',
  content: string,
  toolCalls?: unknown[],
  toolResults?: unknown[]
): ChatMessage {
  const db = getDb();
  const result = db.prepare(`
    INSERT INTO chat_messages (session_id, role, content, tool_calls, tool_results)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    sessionId,
    role,
    content,
    toolCalls ? JSON.stringify(toolCalls) : null,
    toolResults ? JSON.stringify(toolResults) : null
  );

  // Update session activity
  touchSession(sessionId);

  return {
    id: result.lastInsertRowid as number,
    sessionId,
    role,
    content,
    toolCalls: toolCalls ? JSON.stringify(toolCalls) : null,
    toolResults: toolResults ? JSON.stringify(toolResults) : null,
    createdAt: new Date(),
  };
}

/**
 * Get the latest messages of a session, oldest first
 */
export function getSessionMessages(sessionId: number, limit = 50): ChatMessage[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, session_id, role, content, tool_calls, tool_results, created_at
    FROM chat_messages
    WHERE session_id = ?
    ORDER BY id DESC
    LIMIT ?
  `).all(sessionId, limit) as MessageRow[];

  return rows.reverse().map(toMessage);
}

/**
 * Get recent messages across all sessions, oldest first
 */
export function getRecentMessages(limit = 20): ChatMessage[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT id, session_id, role, content, tool_calls, tool_results, created_at
    FROM chat_messages
    ORDER BY id DESC
    LIMIT ?
  `).all(limit) as MessageRow[];

  return rows.reverse().map(toMessage);
}

// ═══════════════════════════════════════════════════════════════════════════
// Symbol Tracking
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Track a symbol mentioned in conversation
 */
export function trackSymbol(sessionId: number, symbol: string, context?: string): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO conversation_symbols (session_id, symbol, context)
    VALUES (?, ?, ?)
  `).run(sessionId, symbol.toUpperCase(), context ?? null);
}

// ═══════════════════════════════════════════════════════════════════════════
// Symbol Extraction
// ═══════════════════════════════════════════════════════════════════════════

/** Capitals people and models write that are not about a company, even if some are also symbols */
const NOT_SYMBOLS = new Set([
  'I', 'A', 'U', 'S', 'E', 'P', 'B', 'M', 'K', 'Q', 'Y',
  'THE', 'AND', 'OR', 'IS', 'IT', 'TO', 'IN', 'ON', 'AT', 'BY', 'FOR', 'OF', 'AS', 'IF', 'BUT', 'NOT',
  'ALL', 'ARE', 'BE', 'CAN', 'DO', 'HAS', 'HE', 'HIS', 'HOW', 'MY', 'NO', 'SO', 'UP', 'WE', 'YOU',
  'BUY', 'SELL', 'HOLD', 'AM', 'PM', 'ET', 'EST', 'EDT', 'UTC', 'N', 'NA', 'OK', 'VS',
  'US', 'USA', 'UK', 'EU', 'USD', 'EUR', 'GBP', 'JPY', 'CAD', 'NYSE',
  'AI', 'CEO', 'CFO', 'IPO', 'SEC', 'FDA', 'FTC', 'DOJ', 'IRS', 'ETF', 'ETFS', 'REIT', 'ESG',
  'GDP', 'CPI', 'PPI', 'PCE', 'PMI', 'FED', 'FOMC', 'ECB', 'OPEC', 'VIX',
  'EPS', 'PE', 'PEG', 'PS', 'PB', 'EV', 'FCF', 'EBIT', 'ROE', 'ROA', 'ROI', 'DCF', 'NAV', 'AUM',
  'YTD', 'YOY', 'QOQ', 'MOM', 'TTM', 'FY', 'CAGR', 'ATH', 'RSI', 'MACD',
  'IV', 'OI', 'DTE', 'ITM', 'OTM', 'ATM',
]);

/**
 * Extract symbols from text (simple regex-based extraction)
 */
export function extractSymbolsFromText(text: string): string[] {
  const matches = text.match(/\b[A-Z]{1,5}\b/g) ?? [];
  return [...new Set(matches.filter(m => !NOT_SYMBOLS.has(m)))];
}

// ═══════════════════════════════════════════════════════════════════════════
// Session Listing & Search
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Get all sessions with message counts
 */
export function getAllSessions(limit = 10): Array<ChatSession & { messageCount: number }> {
  const db = getDb();
  const rows = db.prepare(`
    SELECT
      s.id, s.started_at, s.last_active_at, s.context_summary,
      COUNT(m.id) as message_count
    FROM chat_sessions s
    LEFT JOIN chat_messages m ON m.session_id = s.id
    GROUP BY s.id
    ORDER BY s.last_active_at DESC
    LIMIT ?
  `).all(limit) as Array<{
    id: number;
    started_at: string;
    last_active_at: string;
    context_summary: string | null;
    message_count: number;
  }>;

  return rows.map(row => ({
    id: row.id,
    startedAt: fromDbTime(row.started_at),
    lastActiveAt: fromDbTime(row.last_active_at),
    contextSummary: row.context_summary,
    messageCount: row.message_count,
  }));
}

/**
 * Find the latest messages containing a text, oldest first
 */
export function searchMessages(query: string, limit = 20): ChatMessage[] {
  const db = getDb();
  const searchPattern = `%${query}%`;
  const rows = db.prepare(`
    SELECT id, session_id, role, content, tool_calls, tool_results, created_at
    FROM chat_messages
    WHERE content LIKE ?
    ORDER BY id DESC
    LIMIT ?
  `).all(searchPattern, limit) as MessageRow[];

  return rows.reverse().map(toMessage);
}

/**
 * Get recently discussed symbols, each once with its latest mention
 */
export function getAllTrackedSymbols(limit = 20): ConversationSymbol[] {
  const db = getDb();
  // SQLite fills the other columns from the row with the highest id
  const rows = db.prepare(`
    SELECT MAX(id) AS id, session_id, symbol, mentioned_at, context
    FROM conversation_symbols
    GROUP BY symbol
    ORDER BY MAX(id) DESC
  `).all() as Array<{
    id: number;
    session_id: number;
    symbol: string;
    mentioned_at: string;
    context: string | null;
  }>;

  return rows
    // Earlier versions saved words like GDP as symbols
    .filter(row => !NOT_SYMBOLS.has(row.symbol))
    .slice(0, limit)
    .map(row => ({
      id: row.id,
      sessionId: row.session_id,
      symbol: row.symbol,
      mentionedAt: fromDbTime(row.mentioned_at),
      context: row.context,
    }));
}

// ═══════════════════════════════════════════════════════════════════════════
// Cleanup
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Clean up old sessions (older than 30 days)
 */
export function cleanupOldSessions(): number {
  const db = getDb();
  const result = db.prepare(`
    DELETE FROM chat_sessions
    WHERE last_active_at < datetime('now', '-30 days')
  `).run();

  return result.changes;
}
