/**
 * Live Mode
 *
 * Fetches new prices every few seconds until the user leaves with ESC.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Box as InkBox, Text, useInput } from 'ink';
import {
  getIntradayData,
  getMarketContextQuick,
  getQuotes,
  setLiveMode,
  getRefreshMultiplier,
  getRateLimitStatus,
  type IntradayData,
  type MarketContext,
} from '../../services/market.js';
import type { Quote } from '../../types/index.js';
import { useWindowSize } from '../../design/useWindowSize.js';
import { LIVE_MODE_INTERVAL_MS } from '../../constants/index.js';
import { Panel, PanelRow } from '../../components/core/Panel/index.js';
import { palette } from '../../design/tokens.js';
import { PANEL_WIDTH, QuoteListLiveView, SymbolLiveView } from './LiveViews.js';

interface LiveModeProps {
  symbols: string[];
  /** Called when the user leaves live mode */
  onExit: () => void;
}

type LiveData =
  | { kind: 'one'; data: IntradayData; marketContext: MarketContext }
  | { kind: 'several'; quotes: Quote[] };

const NO_PRICES = 'No live prices right now. Check the symbols and your connection.';

async function loadLiveData(symbols: string[]): Promise<LiveData> {
  if (symbols.length > 1) {
    // Prices saved from an earlier day are not live
    const quotes = (await getQuotes(symbols)).filter(quote => !quote.cachedAt);
    if (quotes.length === 0) throw new Error(NO_PRICES);
    return { kind: 'several', quotes };
  }

  const [data, marketContext] = await Promise.all([getIntradayData(symbols[0]), getMarketContextQuick()]);
  if (!data) throw new Error(NO_PRICES);
  return { kind: 'one', data, marketContext };
}

export function LiveModeView({ symbols: watchSymbols, onExit }: LiveModeProps): React.ReactElement {
  const { rows } = useWindowSize();
  const [liveData, setLiveData] = useState<LiveData | null>(null);
  const [lastUpdate, setLastUpdate] = useState<Date>(new Date());
  const [nextRefresh, setNextRefresh] = useState<number>(LIVE_MODE_INTERVAL_MS / 1000);
  const [error, setError] = useState<string | null>(null);
  const [rateLimitWarning, setRateLimitWarning] = useState<string | null>(null);
  const [currentInterval, setCurrentInterval] = useState(LIVE_MODE_INTERVAL_MS);

  // Store interval refs for cleanup
  const dataIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const countdownIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Handle keyboard input for exit (ESC key only to avoid typing 'q' in input)
  useInput((_input, key) => {
    if (key.escape) onExit();
  });

  const fetchData = useCallback(async () => {
    try {
      // Check rate limit status and adjust refresh interval
      const rateStatus = getRateLimitStatus();
      const multiplier = getRefreshMultiplier();
      const newInterval = LIVE_MODE_INTERVAL_MS * multiplier;

      // Update warning message if throttling
      if (rateStatus.status === 'warning') {
        setRateLimitWarning(`API usage ${rateStatus.percentUsed}% - slowing refresh`);
      } else if (rateStatus.status === 'critical') {
        setRateLimitWarning(`High API usage ${rateStatus.percentUsed}% - refresh slowed 4x`);
      } else if (rateStatus.status === 'blocked') {
        setRateLimitWarning(`Rate limit reached - minimal refresh active`);
      } else {
        setRateLimitWarning(null);
      }

      // Update interval if it changed
      if (newInterval !== currentInterval) {
        setCurrentInterval(newInterval);
        setNextRefresh(newInterval / 1000);
      }

      setLiveData(await loadLiveData(watchSymbols));
      setLastUpdate(new Date());
      setError(null);
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to fetch data';
      // Check if it's a rate limit block
      if (msg.includes('Rate limit')) {
        setRateLimitWarning(msg);
      } else {
        setError(msg);
      }
    }
  }, [watchSymbols.join(','), currentInterval]);

  // Set up intervals with adaptive refresh
  useEffect(() => {
    setLiveMode(true);
    fetchData();

    // Clear existing intervals
    if (dataIntervalRef.current) clearInterval(dataIntervalRef.current);
    if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);

    // Set up data fetch interval (adaptive)
    dataIntervalRef.current = setInterval(fetchData, currentInterval);

    // Set up countdown interval
    countdownIntervalRef.current = setInterval(() => {
      setNextRefresh(prev => {
        if (prev <= 1) return currentInterval / 1000;
        return prev - 1;
      });
    }, 1000);

    return () => {
      if (dataIntervalRef.current) clearInterval(dataIntervalRef.current);
      if (countdownIntervalRef.current) clearInterval(countdownIntervalRef.current);
      setLiveMode(false);
    };
  }, [fetchData, currentInterval]);

  if (error) {
    return (
      <Panel width={PANEL_WIDTH} title="Live Mode">
        <PanelRow>
          <Text color={palette.negative}>{error}</Text>
        </PanelRow>
        <PanelRow>
          <Text color={palette.textTertiary}>Trying again every few seconds. Press ESC to exit</Text>
        </PanelRow>
      </Panel>
    );
  }

  if (!liveData) {
    return (
      <Panel width={PANEL_WIDTH} title="Live Mode">
        <PanelRow>
          <Text color={palette.accent}>{rateLimitWarning ?? 'Loading live data...'}</Text>
        </PanelRow>
      </Panel>
    );
  }

  return (
    <InkBox flexDirection="column">
      {liveData.kind === 'one'
        ? <SymbolLiveView data={liveData.data} marketContext={liveData.marketContext} rows={rows} />
        : <QuoteListLiveView symbols={watchSymbols} quotes={liveData.quotes} rows={rows} />}
      <InkBox paddingX={2}>
        <Text color={rateLimitWarning ? palette.warning : palette.textTertiary} wrap="truncate">
          Updated {lastUpdate.toLocaleTimeString('en-US')}, next in {nextRefresh}s. ESC to exit{rateLimitWarning ? `. ${rateLimitWarning}` : ''}
        </Text>
      </InkBox>
    </InkBox>
  );
}

export default LiveModeView;
