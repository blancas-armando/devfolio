import { describe, it, expect } from 'vitest';
import { validateKeyFormat } from './providers.js';

describe('validateKeyFormat', () => {
  it.each([
    ['openai', 'sk-proj-Ab1_-Cd2_-Ef3_-Gh4'],
    ['openai', 'sk-svcacct-Ab1_-Cd2_-Ef3'],
    ['openai', 'sk-Ab1Cd2Ef3Gh4Ij5'],
    ['anthropic', 'sk-ant-api03-Ab1_-Cd2_-Ef3'],
    ['groq', 'gsk_Ab1Cd2Ef3Gh4'],
  ])('accepts a %s key like %s', (provider, key) => {
    expect(validateKeyFormat(provider, key)).toBe(true);
  });

  it('catches a key pasted under the wrong provider', () => {
    expect(validateKeyFormat('openai', 'sk-ant-api03-Ab1_-Cd2_-Ef3')).toBe(false);
    expect(validateKeyFormat('groq', 'sk-proj-Ab1_-Cd2_-Ef3')).toBe(false);
  });
});
