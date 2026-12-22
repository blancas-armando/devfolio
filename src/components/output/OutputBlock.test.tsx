import React from 'react';
import { expect, it } from 'vitest';
import { Box } from 'ink';
import { render } from 'ink-testing-library';
import { OutputBlock } from './OutputBlock.js';

it('keeps the app open when one screen cannot be drawn', () => {
  // Ink refuses a bare number, which is what `{0 && <Row />}` leaves behind
  const Broken = (): React.ReactElement => <Box>{0}</Box>;
  const { lastFrame } = render(
    <OutputBlock block={{ id: '1', type: 'component', component: <Broken />, timestamp: Date.now() }} />
  );
  expect(lastFrame()).toContain('This screen could not be shown');
});
