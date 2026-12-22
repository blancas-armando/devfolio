import React from 'react';
import { Text } from 'ink';
import { describe, expect, it } from 'vitest';
import { renderAt } from '../../../test/renderAt.js';
import { Panel, PanelRow } from './index.js';

const panel = <Panel width={72} title="AAPL"><PanelRow><Text>Apple Inc.</Text></PanelRow></Panel>;

describe('Panel', () => {
  it('asks for a wider window instead of breaking the box, and follows a resize', async () => {
    const { lastFrame, resize } = renderAt(60, panel);
    expect(lastFrame()).toContain('This needs 72 columns. Widen the window');
    expect(lastFrame()).not.toMatch(/[╭│╰]/);

    await new Promise(resolve => setTimeout(resolve, 20)); // Effects run after the first paint
    resize(80);
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(lastFrame()).toContain('│ Apple Inc.');
  });
});
