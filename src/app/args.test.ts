import { expect, it } from 'vitest';
import { answerArgs, COMMAND_HINT } from './args.js';

it('answers --help and --version wherever they are', () => {
  expect(answerArgs(['--version'], '1.2.3')).toBe('1.2.3');
  expect(answerArgs(['-v'], '1.2.3')).toBe('1.2.3');
  expect(answerArgs(['-h'], '1.2.3')).toContain('Commands are typed inside');
  expect(answerArgs(['s', '--help'], '1.2.3')).toContain('DevFolio 1.2.3');
});

it('opens the app for anything else', () => {
  expect(answerArgs([], '1.2.3')).toBeNull();
  expect(answerArgs(['s', 'AAPL'], '1.2.3')).toBeNull();
  expect(COMMAND_HINT).not.toContain('\n');
});
