/**
 * HelpScreen Component
 *
 * Displays all available commands organized by category.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import { palette, semantic } from '../../design/tokens.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';

interface CommandSection {
  title: string;
  commands: { cmd: string; desc: string }[];
}

const sections: CommandSection[] = [
  {
    title: 'MARKET',
    commands: [
      { cmd: 'b, brief', desc: 'AI market analysis' },
      { cmd: 'pulse', desc: 'Market alerts & AI take' },
      { cmd: 'pulse config', desc: 'See the alert limits' },
      { cmd: 'pulse set <key> <N>', desc: 'Change a limit: vix, drop, rise, mover' },
      { cmd: 'sc, screen <p>', desc: 'Stock screener (gainers, value...)' },
      { cmd: 'n, news [SYM]', desc: 'Market or stock news' },
      { cmd: 'read <N>', desc: 'Read article N' },
      { cmd: 'live [SYM]...', desc: 'Prices that refresh on their own' },
    ],
  },
  {
    title: 'STOCKS',
    commands: [
      { cmd: 's <SYM> [TF]', desc: 'Stock profile (s AAPL 1y)' },
      { cmd: 'r <SYM>', desc: 'AI research report' },
      { cmd: 'e <SYM>', desc: 'Earnings report' },
      { cmd: 'fin <SYM> [type] [q]', desc: 'Financial statements' },
      { cmd: 'hist <SYM>', desc: 'Historical trends & milestones' },
      { cmd: 'why <SYM>', desc: 'Explain stock movement' },
      { cmd: 'cs <S1> <S2>...', desc: 'Compare 2 to 4 stocks' },
    ],
  },
  {
    title: 'ETFs',
    commands: [
      { cmd: 'etf <SYM>', desc: 'ETF profile (etf VTI)' },
      { cmd: 'compare <S1> <S2>...', desc: 'Compare 2 or 3 ETFs' },
    ],
  },
  {
    title: 'OPTIONS & CRYPTO',
    commands: [
      { cmd: 'options <SYM>', desc: 'Options overview' },
      { cmd: 'chain <SYM> [date]', desc: 'Options chain (chain AAPL 2027-01-15)' },
      { cmd: 'crypto', desc: 'Top 50 cryptocurrencies' },
      { cmd: 'c <SYM>', desc: 'Crypto profile (c BTC)' },
    ],
  },
  {
    title: 'SEC FILINGS',
    commands: [
      { cmd: 'filings <SYM>', desc: 'List 10-K, 10-Q, 8-K' },
      { cmd: 'filing <N>', desc: 'Read filing N' },
      { cmd: 'filings <SYM> cache', desc: 'Index filings for search' },
      { cmd: 'filings <SYM> search <q>', desc: 'Search cached filings' },
      { cmd: 'filings <SYM> risks', desc: 'Compare risk factors' },
    ],
  },
  {
    title: 'PORTFOLIO',
    commands: [
      { cmd: 'w, watchlist', desc: 'View watchlist + events' },
      { cmd: 'p, portfolio', desc: 'View portfolio' },
      { cmd: 'add <SYM>...', desc: 'Add to watchlist' },
      { cmd: 'add 10 AAPL at 150', desc: 'Add shares you own, no AI needed' },
      { cmd: 'rm <SYM>...', desc: 'Remove from watchlist' },
      { cmd: 'sold 5 AAPL', desc: 'Take out shares you sold, no AI needed' },
      { cmd: 'rm AAPL from portfolio', desc: 'Remove all shares of a stock' },
      { cmd: 'groups', desc: 'List saved comparison groups' },
      { cmd: 'group save <name>', desc: 'Save your last comparison' },
      { cmd: 'group load <name>', desc: 'Compare a saved group again' },
    ],
  },
  {
    title: 'OTHER',
    commands: [
      { cmd: 'preferences', desc: 'View learned preferences' },
      { cmd: 'prefs reset', desc: 'Clear all preferences' },
      { cmd: 'recall', desc: 'View conversation history' },
      { cmd: 'recall search <q>', desc: 'Search past messages' },
      { cmd: 'export <target>', desc: 'Export data (watchlist, portfolio...)' },
      { cmd: 'setup', desc: 'Connect ChatGPT or an AI key, sign out' },
      { cmd: 'alert webhook <cmd>', desc: 'Manage alert webhooks' },
      { cmd: 'history [N]', desc: 'Show command history' },
      { cmd: 'tutorial', desc: 'Where to start' },
      { cmd: 'clear, home', desc: 'Clear screen' },
      { cmd: '?, help', desc: 'Show this help' },
      { cmd: 'q, quit', desc: 'Exit' },
    ],
  },
];

/** How to write a command, from the help list; empty when there is no such command */
export function usageFor(command: string): string[] {
  return sections
    .flatMap(section => section.commands)
    .filter(({ cmd }) => cmd.split(/[\s,]+/).filter(word => /^[a-z?]+$/.test(word)).slice(0, 2).includes(command))
    .map(({ cmd, desc }) => `${cmd}  ${desc}`);
}

export function HelpScreen(): React.ReactElement {
  return (
    <InkBox flexDirection="column">
      <Panel width={72} title="DevFolio Commands">
        {sections.map((section) => (
          <Section key={section.title} title={section.title}>
            {section.commands.map(({ cmd, desc }) => (
              <PanelRow key={cmd}>
                <InkBox width={28}>
                  <Text color={semantic.command}>{cmd}</Text>
                </InkBox>
                <Text color={palette.textTertiary}>{desc}</Text>
              </PanelRow>
            ))}
          </Section>
        ))}
      </Panel>

      {/* Tips */}
      <InkBox flexDirection="column" marginLeft={2}>
        <Text bold color={palette.info}>Tips</Text>
        <Text color={palette.textTertiary}>- Tab completes commands and symbols, up arrow brings back earlier ones</Text>
        <Text color={palette.textTertiary}>- Ctrl+C cancels, Ctrl+R runs the last view again, Ctrl+L clears</Text>
        <Text color={palette.textTertiary}>- Timeframes: 1d, 5d, 1m, 3m, 6m, 1y, 5y (e.g. s AAPL 1y)</Text>
        <Text color={palette.textTertiary}>- Use natural language: "tell me about Apple"</Text>
      </InkBox>
    </InkBox>
  );
}

export default HelpScreen;
