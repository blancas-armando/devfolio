import type { Key } from 'ink';
import { stripControlCodes } from '../../utils/html.js';

/** The typed line, split at the cursor */
export type Line = { before: string; after: string };

/** A line with the cursor at its end */
export const lineOf = (text: string): Line => ({ before: text, after: '' });

/** Pasted text can span several lines, but a command is always one */
function toOneLine(input: string): string {
  return stripControlCodes(input.replace(/\s*[\r\n]+\s*$/, '').replace(/[\r\n\t]+/g, ' '));
}

/** The line after a key press; the same line when the key doesn't edit it */
export function editLine(line: Line, input: string, key: Key): Line {
  const { before, after } = line;
  // Spreading splits a string into whole characters, so an emoji is never cut in half
  const last = [...before].at(-1) ?? '';
  const next = [...after][0] ?? '';

  if (key.leftArrow) return { before: before.slice(0, before.length - last.length), after: last + after };
  if (key.rightArrow) return { before: before + next, after: after.slice(next.length) };
  // Most terminals report the backspace key as delete
  if (key.backspace || key.delete) return { before: before.slice(0, before.length - last.length), after };
  if (key.ctrl) return line;
  return { before: before + toOneLine(input), after };
}
