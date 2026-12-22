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

  it('leaves room at 24 rows for the input and three lines of suggestions', () => {
    const NEEDED_BELOW = 9;
    const { lastFrame } = renderAt(80, <WelcomeScreen version="1.1.0" newVersion="1.2.0" hasAI={false} />, 24);
    expect(lastFrame()).toContain('Version 1.2.0 is out: npm install -g devfolio-cli@latest');
    // Ink erases the terminal's history when its output is as tall as the window
    expect(lastFrame().split('\n').length + NEEDED_BELOW).toBeLessThan(24);
  });
});
