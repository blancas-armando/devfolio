import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Keeps tests away from the developer's own data, keys and ChatGPT sign-in
    env: { HOME: mkdtempSync(join(tmpdir(), 'devfolio-test-')) },
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/index.tsx'],
    },
  },
  resolve: {
    alias: {
      '@': '/src',
    },
  },
});
