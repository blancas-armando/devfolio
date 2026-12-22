/**
 * User Preferences Service
 * Learns and stores user preferences from conversations
 */

import { getDb } from './index.js';
import { fromDbTime } from './time.js';

// ═══════════════════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════════════════

export interface UserPreference {
  key: string;
  value: string;
  confidence: number;
  lastUpdated: Date;
}

// Well-known preference keys
export type PreferenceKey =
  | 'risk_tolerance'      // 'conservative' | 'moderate' | 'aggressive'
  | 'investment_style'    // 'growth' | 'value' | 'income' | 'balanced'
  | 'time_horizon'        // 'short' | 'medium' | 'long'
  | 'sectors_interest'    // comma-separated: 'tech,healthcare,finance'
  | 'sectors_avoid'       // comma-separated sectors to avoid
  | 'market_cap_pref'     // 'small' | 'mid' | 'large' | 'any'
  | 'dividend_focus'      // 'yes' | 'no' | 'moderate'
  | 'esg_focus'           // 'yes' | 'no'
  | 'crypto_interest'     // 'yes' | 'no' | 'moderate'
  | 'options_interest'    // 'yes' | 'no'
  | 'analysis_depth'      // 'quick' | 'detailed'
  | 'communication_style'; // 'brief' | 'detailed' | 'technical'

// ═══════════════════════════════════════════════════════════════════════════
// Preference Management
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Get a specific preference
 */
export function getPreference(key: string): UserPreference | null {
  const db = getDb();
  const row = db.prepare(`
    SELECT key, value, confidence, last_updated
    FROM user_preferences
    WHERE key = ?
  `).get(key) as {
    key: string;
    value: string;
    confidence: number;
    last_updated: string;
  } | undefined;

  if (!row) return null;

  return {
    key: row.key,
    value: row.value,
    confidence: row.confidence,
    lastUpdated: fromDbTime(row.last_updated),
  };
}

/**
 * Get all preferences
 */
export function getAllPreferences(): UserPreference[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT key, value, confidence, last_updated
    FROM user_preferences
    ORDER BY key
  `).all() as Array<{
    key: string;
    value: string;
    confidence: number;
    last_updated: string;
  }>;

  return rows.map(row => ({
    key: row.key,
    value: row.value,
    confidence: row.confidence,
    lastUpdated: fromDbTime(row.last_updated),
  }));
}

/**
 * Set a preference (insert or update)
 */
export function setPreference(key: string, value: string, confidence = 0.5): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO user_preferences (key, value, confidence, last_updated)
    VALUES (?, ?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      confidence = excluded.confidence,
      last_updated = datetime('now')
  `).run(key, value, confidence);
}

/**
 * Update preference confidence (for learning from repeated signals)
 */
export function updateConfidence(key: string, delta: number): void {
  const db = getDb();
  db.prepare(`
    UPDATE user_preferences
    SET confidence = MIN(1.0, MAX(0.0, confidence + ?)),
        last_updated = datetime('now')
    WHERE key = ?
  `).run(delta, key);
}

/**
 * Delete a preference
 */
export function deletePreference(key: string): void {
  const db = getDb();
  db.prepare('DELETE FROM user_preferences WHERE key = ?').run(key);
}

/**
 * Clear all preferences
 */
export function clearAllPreferences(): number {
  const db = getDb();
  const result = db.prepare('DELETE FROM user_preferences').run();
  return result.changes;
}

/**
 * Get count of preferences
 */
export function getPreferenceCount(): number {
  const db = getDb();
  const row = db.prepare('SELECT COUNT(*) as count FROM user_preferences').get() as { count: number };
  return row.count;
}

// ═══════════════════════════════════════════════════════════════════════════
// Preference Inference
// ═══════════════════════════════════════════════════════════════════════════

type InferredPreference = { key: PreferenceKey; value: string; confidence: number };

// Only sentences that start like these say something about the user
const LIKES = /^(?:i|i'm|i am) (?:(?:really|mostly|mainly|usually|a|an) )*(?:like|love|prefer|want|buy|hold|trade|invest|focus|interested|saving|conservative|aggressive|growth|value|dividend|long-term|short-term|swing|day)\b/;
const MY_STYLE = /^my (?:risk tolerance|investment style|strategy|time horizon|focus|goal)\b/;
const DISLIKES = /^(?:i|i'm|i am) (?:(?:really|usually|want to|try to|prefer to) )*(?:(?:don't|do not|never|not) (?:really )?(?:like|want|buy|hold|trade|invest|interested|touch)|avoid|hate|dislike|stay away from)\b/;
// "I like tech, not banks" and "I want to know the value of AAPL" are too easy to get wrong
const UNCLEAR = /\b(?:not|no|never|don't|without|except|instead|than|if|how|what|why|whether|about|to know|to see|to compare|the value)\b/;

type Topic = InferredPreference & { pattern: RegExp; whenDisliked?: string };

/** Checked in order; only the first match for a key counts */
const TOPICS: Topic[] = [
  { key: 'risk_tolerance', value: 'conservative', confidence: 0.6, pattern: /\b(?:conservative|low[- ]risk|safe|tolerance is low)\b/ },
  { key: 'risk_tolerance', value: 'aggressive', confidence: 0.6, pattern: /\b(?:aggressive|high[- ]risk|tolerance is high)\b/ },
  { key: 'investment_style', value: 'income', confidence: 0.5, pattern: /\b(?:dividends?|income) ?(?:stocks|investor|funds|focused|-focused|$)/ },
  { key: 'investment_style', value: 'growth', confidence: 0.5, pattern: /\bgrowth (?:stocks|investor|companies|funds)\b/ },
  { key: 'investment_style', value: 'value', confidence: 0.5, pattern: /\b(?:value|undervalued) (?:stocks|investor|companies|funds)\b/ },
  { key: 'dividend_focus', value: 'yes', whenDisliked: 'no', confidence: 0.6, pattern: /\bdividends?\b/ },
  { key: 'time_horizon', value: 'long', confidence: 0.6, pattern: /\b(?:long[- ]term|retirement|for years)\b/ },
  { key: 'time_horizon', value: 'short', confidence: 0.5, pattern: /\b(?:short[- ]term|(?:swing|day) trad(?:e|er|ing))\b/ },
  { key: 'market_cap_pref', value: 'small', confidence: 0.6, pattern: /\bsmall[- ]caps?\b/ },
  { key: 'market_cap_pref', value: 'large', confidence: 0.6, pattern: /\b(?:large[- ]caps?|mega[- ]caps?|blue[- ]chips?)\b/ },
  { key: 'crypto_interest', value: 'yes', whenDisliked: 'no', confidence: 0.7, pattern: /\b(?:crypto|bitcoin|ethereum)\b/ },
  { key: 'options_interest', value: 'yes', whenDisliked: 'no', confidence: 0.6, pattern: /\boptions\b/ },
  { key: 'esg_focus', value: 'yes', whenDisliked: 'no', confidence: 0.6, pattern: /\b(?:esg|sustainable|ethical)\b/ },
];

const SECTORS: Array<[name: string, pattern: RegExp]> = [
  ['technology', /\b(?:tech|technology)\b/],
  ['healthcare', /\b(?:healthcare|pharma|biotech)\b/],
  ['finance', /\b(?:finance|financials|banks|banking|fintech)\b/],
  ['energy', /\b(?:energy|oil|renewables?)\b/],
  ['consumer', /\b(?:consumer|retail)\b/],
];

/** Split into statements, so "I like tech but I don't like banks" gives two; questions are left out */
function toStatements(text: string): string[] {
  const sentences = text.toLowerCase().replaceAll('\u2019', "'").match(/[^.!?;\n]+[.!?;]?/g) ?? [];
  return sentences
    .filter((sentence) => !sentence.endsWith('?'))
    .flatMap((sentence) => sentence.split(/(?:,| but| and| so)+ (?=i\b|my\b)/))
    .map((statement) => statement.trim());
}

/**
 * Infer preferences from what users clearly say about themselves, like "I prefer dividend stocks"
 * Anything less clear is skipped: a missed preference is better than a wrong one
 */
export function inferPreferences(text: string): InferredPreference[] {
  const inferred = new Map<PreferenceKey, InferredPreference>();

  for (const statement of toStatements(text)) {
    const disliked = DISLIKES.test(statement);
    if (!disliked && !LIKES.test(statement) && !MY_STYLE.test(statement)) continue;
    if (UNCLEAR.test(statement.replace(DISLIKES, ''))) continue;

    for (const { key, value, whenDisliked, confidence, pattern } of TOPICS) {
      const learned = disliked ? whenDisliked : value;
      if (learned && pattern.test(statement) && !inferred.has(key)) {
        inferred.set(key, { key, value: learned, confidence });
      }
    }

    const sectors = SECTORS.filter(([, pattern]) => pattern.test(statement)).map(([name]) => name);
    if (sectors.length > 0) {
      const key = disliked ? 'sectors_avoid' : 'sectors_interest';
      inferred.set(key, { key, value: sectors.join(','), confidence: 0.4 });
    }
  }

  return [...inferred.values()];
}

/** Result of learning from text */
export interface LearnedPreference {
  key: PreferenceKey;
  value: string;
  confidence: number;
  action: 'new' | 'updated' | 'reinforced';
}

const OPPOSITE_SECTORS: Partial<Record<PreferenceKey, PreferenceKey>> = {
  sectors_interest: 'sectors_avoid',
  sectors_avoid: 'sectors_interest',
};

/** Add sectors to the ones already known, and take them off the opposite list */
function mergeSectors(value: string, existing: UserPreference | null, opposite: PreferenceKey): string {
  const sectors = value.split(',');
  const other = getPreference(opposite);
  if (other) {
    const kept = other.value.split(',').filter((sector) => !sectors.includes(sector));
    if (kept.length > 0) setPreference(opposite, kept.join(','), other.confidence);
    else deletePreference(opposite);
  }
  return [...new Set([...(existing?.value.split(',') ?? []), ...sectors])].join(',');
}

/**
 * Learn preferences from text (infer and store)
 * Returns what was learned for transparency
 */
export function learnFromText(text: string): LearnedPreference[] {
  return inferPreferences(text).map(({ key, value: stated, confidence }) => {
    const existing = getPreference(key);
    const opposite = OPPOSITE_SECTORS[key];
    const value = opposite ? mergeSectors(stated, existing, opposite) : stated;

    if (existing?.value === value) {
      updateConfidence(key, 0.1);
      return { key, value, confidence: Math.min(1.0, existing.confidence + 0.1), action: 'reinforced' };
    }
    // The latest clear statement wins, so users can change their mind
    setPreference(key, value, confidence);
    return { key, value, confidence, action: existing ? 'updated' : 'new' };
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// Context Building
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Build a preference context string for AI prompts
 */
export function buildPreferenceContext(): string {
  const prefs = getAllPreferences();

  if (prefs.length === 0) {
    return '';
  }

  const lines: string[] = ['USER PREFERENCES:'];

  for (const pref of prefs) {
    // Only include preferences with reasonable confidence
    if (pref.confidence >= 0.4) {
      const label = pref.key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
      lines.push(`- ${label}: ${pref.value}`);
    }
  }

  return lines.length > 1 ? lines.join('\n') : '';
}

/**
 * Get preference value or default
 */
export function getPreferenceValue(key: PreferenceKey, defaultValue: string): string {
  const pref = getPreference(key);
  return pref?.value ?? defaultValue;
}
