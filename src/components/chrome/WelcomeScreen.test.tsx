import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderAt } from '../../test/renderAt.js';
import { WelcomeScreen } from './WelcomeScreen.js';

const BIG_LOGO = '██████╗';
const nextPaint = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 20));

describe('WelcomeScreen', () => {
  it('uses the large logo only where it fits, and follows a resize', async () => {
    const { lastFrame, resize } = renderAt(100, <WelcomeScreen />, 40);
    expect(lastFrame()).toContain(BIG_LOGO);
    await nextPaint();
    resize(60);
    await nextPaint();
    expect(lastFrame()).not.toContain(BIG_LOGO);
    expect(renderAt(100, <WelcomeScreen />, 24).lastFrame()).not.toContain(BIG_LOGO);
  });
});
