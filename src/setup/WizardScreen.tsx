/**
 * One screen of the setup wizard: a titled box with its key hints at the bottom
 */

import React from 'react';
import { Text } from 'ink';
import { Panel, PanelRow, Section } from '../components/core/Panel/index.js';
import { palette } from '../design/tokens.js';

const WIDTH = 60;

interface WizardScreenProps {
  title: string;
  titleColor?: string;
  /** Keys and what they do; the first one is highlighted */
  hints?: Array<[key: string, label: string]>;
  children: React.ReactNode;
}

export function WizardScreen({ title, titleColor, hints = [], children }: WizardScreenProps): React.ReactElement {
  return (
    <Panel width={WIDTH} title={title} titleColor={titleColor}>
      {children}
      {hints.length > 0 && (
        <Section>
          <Row>
            {hints.map(([key, label], i) => (
              <Text key={key}>
                {i > 0 && '  '}
                <Text color={i === 0 ? palette.info : palette.textTertiary}>[{key}]</Text> {label}
              </Text>
            ))}
          </Row>
        </Section>
      )}
    </Panel>
  );
}

export function Row({ color, children }: { color?: string; children?: React.ReactNode }): React.ReactElement {
  return <PanelRow><Text color={color}>{children ?? ' '}</Text></PanelRow>;
}
