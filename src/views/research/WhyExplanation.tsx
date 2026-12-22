/**
 * WhyExplanation Component
 *
 * Displays AI explanation for stock movements with
 * headline, factors, and related news context.
 */

import React from 'react';
import { Box as InkBox, Text } from 'ink';
import type { WhyExplanation } from '../../services/why.js';
import { WrappedText } from '../../components/output/WrappedText.js';
import { Panel, PanelRow, Section } from '../../components/core/Panel/index.js';
import { palette, semantic } from '../../design/tokens.js';
import { symbols } from '../../design/symbols.js';
import { formatMoney, formatPercent } from '../../utils/format.js';
import { stripControlCodes } from '../../utils/html.js';

export interface WhyExplanationProps {
  explanation: WhyExplanation;
}

export function WhyExplanationView({ explanation }: WhyExplanationProps): React.ReactElement {
  const isUp = explanation.changePercent >= 0;

  return (
    <Panel width={66} title={`Why is ${explanation.symbol} ${isUp ? 'up' : 'down'}?`}>
      {/* Price and change */}
      <PanelRow>
        <Text bold color={palette.text}>{formatMoney(explanation.price, explanation.currency)}</Text>
        <Text>  </Text>
        <Text color={isUp ? semantic.positive : semantic.negative}>
          {isUp ? symbols.arrowUp : symbols.arrowDown} {formatPercent(explanation.changePercent)}
        </Text>
      </PanelRow>

      {/* Headline */}
      <Section>
        <PanelRow>
          <InkBox width={60}>
            <Text bold color={palette.warning} wrap="wrap">{stripControlCodes(explanation.headline)}</Text>
          </InkBox>
        </PanelRow>
      </Section>

      {/* Explanation */}
      <Section>
        <PanelRow>
          <InkBox width={60}>
            <WrappedText color={palette.text} text={explanation.explanation} />
          </InkBox>
        </PanelRow>
      </Section>

      {/* Key Factors */}
      {explanation.factors.length > 0 && (
        <Section title="Key Factors">
          {explanation.factors.map((factor, i) => (
            <PanelRow key={i}>
              <InkBox flexShrink={0}><Text color={palette.text}>{symbols.bullet} </Text></InkBox>
              <WrappedText text={factor} />
            </PanelRow>
          ))}
        </Section>
      )}

      {/* Related News */}
      {explanation.newsContext.length > 0 && (
        <Section title="Related News">
          {explanation.newsContext.map((news, i) => (
            <PanelRow key={i}>
              <InkBox width={60}>
                <WrappedText color={palette.textSecondary} text={news} />
              </InkBox>
            </PanelRow>
          ))}
        </Section>
      )}
    </Panel>
  );
}

export default WhyExplanationView;
