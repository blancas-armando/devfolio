import { useCallback, useState } from 'react';
import { getHistory } from '../../db/history.js';
import { getWatchlist } from '../../db/watchlist.js';

export interface UseHistoryResult {
  history: string[];
  /** Read the saved history again, after a command was added */
  reload: () => void;
}

function loadHistory(): string[] {
  try {
    return getHistory(100).map(h => h.command);
  } catch {
    return [];
  }
}

export function useHistory(): UseHistoryResult {
  const [history, setHistory] = useState(loadHistory);
  const reload = useCallback(() => setHistory(loadHistory()), []);

  return { history, reload };
}

/** The watchlist for suggestions; without a readable database there is nothing to suggest */
export function loadWatchlist(): string[] {
  try {
    return getWatchlist();
  } catch {
    return [];
  }
}
