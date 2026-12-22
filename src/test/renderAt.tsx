/**
 * Renders like ink-testing-library, but in a window of a chosen width that can be resized
 */

import type React from 'react';
import { EventEmitter } from 'node:events';
import { render } from 'ink';

class FakeWindow extends EventEmitter {
  frame = '';

  constructor(public columns: number, public rows: number) {
    super();
  }

  write = (frame: string): boolean => {
    this.frame = frame;
    return true;
  };
}

type RenderedView = { lastFrame: () => string; resize: (columns: number) => void };

export function renderAt(columns: number, view: React.ReactElement, rows = 24): RenderedView {
  const window = new FakeWindow(columns, rows);
  render(view, { stdout: window as unknown as NodeJS.WriteStream, debug: true, patchConsole: false });

  return {
    lastFrame: () => window.frame,
    resize: (newColumns) => {
      window.columns = newColumns;
      window.emit('resize');
    },
  };
}

/** Whether every line of a panel is exactly as wide as its top border */
export function isEvenBox(frame: string): boolean {
  const lines = frame.split('\n').filter(line => line.trim() !== '');
  return lines.every(line => line.trimEnd().length === lines[0].trimEnd().length);
}
