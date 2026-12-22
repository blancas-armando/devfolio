import { describe, expect, it } from 'vitest';
import { chunkText, detectSections } from './chunker.js';
import { previewAround } from './search.js';

const risk = 'Tariffs could raise our costs and lower our margins in every region where we sell. ';
const filing = [
  'Item 1. Business 1', 'Item 1A. Risk Factors 5', 'Item 7. Management’s Discussion 20',
  'Item 1. Business', 'We sell phones.',
  'Item 1A. Risk Factors', ...Array.from({ length: 200 }, () => risk),
  'Item 7. Management’s Discussion', 'As described in Item 1A. Risk Factors, costs rose.',
].join('\n');

describe('filing sections', () => {
  it('reads the sections themselves, not the table of contents', () => {
    const sections = detectSections(filing);
    expect(sections.map(({ section }) => section.name)).toEqual(['Business', 'Risk Factors', 'MD&A']);
    expect(sections[0].content).toContain('We sell phones.');
  });

  it('splits a long section into passages small enough to search', () => {
    const chunks = chunkText(detectSections(filing)[1].content, 'Risk Factors');
    expect(chunks.length).toBeGreaterThan(3);
    expect(Math.max(...chunks.map(chunk => chunk.tokenCount))).toBeLessThanOrEqual(1500);
  });

  it('previews the part that matched', () => {
    expect(previewAround(`${'intro '.repeat(200)}then tariffs rose`, 'tariffs')).toContain('tariffs rose');
  });
});
