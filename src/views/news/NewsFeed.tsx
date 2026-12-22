/**
 * NewsFeed Component
 *
 * Displays a list of news articles.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { NewsArticle } from '../../services/market.js';
import { WrappedText } from '../../components/output/WrappedText.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { stripControlCodes } from '../../utils/html.js';

export interface NewsFeedProps {
  articles: NewsArticle[];
  /** The symbols the articles are about; none for market news */
  symbols?: string[];
  /** Symbols that were asked for but not covered */
  leftOut?: string[];
  maxArticles?: number;
}

// Format time ago
function formatTimeAgo(date: Date): string {
  const now = Date.now();
  const diffMs = now - date.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 60) {
    return `${diffMins}m ago`;
  } else if (diffHours < 24) {
    return `${diffHours}h ago`;
  } else {
    return `${diffDays}d ago`;
  }
}

// News article row component
function NewsArticleRow({
  article,
  index,
}: {
  article: NewsArticle;
  index: number;
}): React.ReactElement {
  const timeAgo = formatTimeAgo(article.publishedAt);

  const symbolsStr = article.symbols.slice(0, 3).join(', ');

  return (
    <>
      {/* Title line */}
      <PanelRow>
        <InkBox width={5} flexShrink={0}>
          <Text color={palette.info}>[{index + 1}]</Text>
        </InkBox>
        <WrappedText text={article.title} />
      </PanelRow>

      {/* Meta line */}
      <PanelRow>
        <InkBox marginLeft={5}>
          <Text color={palette.textTertiary}>{stripControlCodes(article.publisher)}</Text>
          <Text color={palette.textTertiary}> {symbols.bullet} </Text>
          <Text color={palette.textTertiary}>{timeAgo}</Text>
          {symbolsStr && (
            <>
              <Text color={palette.textTertiary}> {symbols.bullet} </Text>
              <Text color={semantic.command}>{symbolsStr}</Text>
            </>
          )}
        </InkBox>
      </PanelRow>
    </>
  );
}

export function NewsFeed({
  articles,
  symbols: forSymbols = [],
  leftOut = [],
  maxArticles = 12,
}: NewsFeedProps): React.ReactElement {
  const displayArticles = articles.slice(0, maxArticles);

  const title = forSymbols.length > 0
    ? `News: ${forSymbols.join(', ')}`
    : 'Market News';

  return (
    <Panel width={72} title={title}>
      {/* Articles */}
      {displayArticles.length === 0 ? (
        <PanelRow>
          <Text color={palette.textTertiary}>No recent news available</Text>
        </PanelRow>
      ) : (
        <>
          {displayArticles.map((article, index) => (
            <React.Fragment key={article.link}>
              <NewsArticleRow article={article} index={index} />
              {index < displayArticles.length - 1 && <PanelRow><Text> </Text></PanelRow>}
            </React.Fragment>
          ))}
        </>
      )}

      {/* Footer */}
      <Section>
        {leftOut.length > 0 && (
          <PanelRow>
            <WrappedText
              color={semantic.warning}
              text={`Covers ${forSymbols.length} of ${forSymbols.length + leftOut.length} symbols. For more, type: news ${leftOut.slice(0, forSymbols.length).join(' ')}`}
            />
          </PanelRow>
        )}
        <PanelRow>
          <Text color={palette.textTertiary}>Type "read N" to read article</Text>
        </PanelRow>
      </Section>
    </Panel>
  );
}

export default NewsFeed;
