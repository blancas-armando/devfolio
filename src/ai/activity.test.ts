import { expect, it } from 'vitest';
import type { ToolResult } from '../types/index.js';
import { describeActivity } from './activity.js';

it('lists lookups and failures, and says when nothing changed', () => {
  const calls = [
    { id: '1', name: 'lookup_stock', arguments: { symbol: 'mu' } },
    { id: '2', name: 'read_filing', arguments: { symbol: 'MU', topic: 'demand' } },
    { id: '3', name: 'get_options', arguments: { symbol: 'ZZZ' } },
    { id: '4', name: 'sell_holding', arguments: { symbol: 'MU', shares: 1 } },
  ];
  const results: ToolResult[] = [
    { name: 'lookup_stock', result: { price: '$1.00' } },
    { name: 'read_filing', result: { passages: [] } },
    { name: 'get_options', result: { error: 'No options' } },
    { name: 'sell_holding', result: { sold: 1 }, changed: 'took 1 MU out of your portfolio, 2 left' },
  ];
  expect(describeActivity(calls, results)).toBe('Looked up: MU figures; MU filing text. Failed: ZZZ options');
  expect(describeActivity(calls.slice(0, 1), results.slice(0, 1))).toBe('Looked up: MU figures. Changed: nothing');
});
