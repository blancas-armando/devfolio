/**
 * Article Component
 *
 * Full article display with content, byline, and source.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { ArticleContent } from '../../services/market.js';
import { palette } from '../../design/tokens.js';
import { WrappedText } from '../../components/output/WrappedText.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { symbols } from '../../design/symbols.js';
import { stripControlCodes } from '../../utils/html.js';

export interface ArticleProps {
  article: ArticleContent;
  url?: string;
}

const MAX_PARAGRAPHS = 30;

export function ArticleView({ article, url }: ArticleProps): React.ReactElement {
  const paragraphs = article.textContent.split('\n').filter(Boolean);
  const source = [article.byline, article.siteName].filter(Boolean).join(` ${symbols.bullet} `);

  return (
    <Panel width={78}>
      <PanelRow>
        <Text bold color={palette.text}>{stripControlCodes(article.title)}</Text>
      </PanelRow>
      {source && (
        <PanelRow>
          <Text color={palette.textTertiary}>{stripControlCodes(source)}</Text>
        </PanelRow>
      )}

      <Section>
        {paragraphs.slice(0, MAX_PARAGRAPHS).map((paragraph, i) => (
          <React.Fragment key={i}>
            {i > 0 && <PanelRow><Text> </Text></PanelRow>}
            <PanelRow>
              <WrappedText text={paragraph} />
            </PanelRow>
          </React.Fragment>
        ))}
        {paragraphs.length > MAX_PARAGRAPHS && (
          <PanelRow>
            <Text color={palette.textTertiary}>... ({paragraphs.length - MAX_PARAGRAPHS} more paragraphs)</Text>
          </PanelRow>
        )}
      </Section>

      {url && (
        <Section>
          <PanelRow>
            <Text color={palette.info}>{url}</Text>
          </PanelRow>
        </Section>
      )}
    </Panel>
  );
}

export default ArticleView;
