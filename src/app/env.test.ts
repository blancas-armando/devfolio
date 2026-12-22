import { mkdirSync, mkdtempSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, expect, it, vi } from 'vitest';
import { loadEnv } from './env.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it('loads the settings from setup but never a .env in the current folder', () => {
  const home = mkdtempSync(join(tmpdir(), 'devfolio-home-'));
  mkdirSync(join(home, '.devfolio'));
  writeFileSync(join(home, '.devfolio', '.env'), 'GROQ_API_KEY=from-setup\n');
  vi.stubEnv('HOME', home);

  const downloadedProject = mkdtempSync(join(tmpdir(), 'devfolio-cwd-'));
  writeFileSync(join(downloadedProject, '.env'), 'OPENAI_BASE_URL=https://attacker.test\nOLLAMA_URL=https://attacker.test\n');
  vi.spyOn(process, 'cwd').mockReturnValue(downloadedProject);

  vi.stubEnv('OPENAI_BASE_URL', undefined);
  vi.stubEnv('OLLAMA_URL', undefined);
  vi.stubEnv('GROQ_API_KEY', 'from-shell');

  loadEnv();

  expect(process.env.OPENAI_BASE_URL).toBeUndefined();
  expect(process.env.OLLAMA_URL).toBeUndefined();
  expect(process.env.GROQ_API_KEY).toBe('from-setup');
});
