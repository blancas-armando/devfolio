/**
 * Setting up ChatGPT in the wizard, against a local fake of OpenAI's servers
 */

import React from 'react';
import { render } from 'ink-testing-library';
import { chmodSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getCredentialsPath, isSignedIn, readCredentials, writeCredentials } from '../ai/chatgpt/credentials.js';
import { startFakeOpenAI, type FakeOpenAI } from '../ai/chatgpt/fakeOpenAI.js';
import { getEnvPath, saveProvider } from './envWriter.js';
import { SetupWizard } from './SetupWizard.js';

const ENTER = '\r';
const ESC = '\u001B';

// The user's browser: approves DevFolio unless a test says otherwise
let browser: (url: string) => void;
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  execFile: (_command: string, args: string[]) => browser(args.at(-1) ?? ''),
}));

let openai: FakeOpenAI;

beforeEach(async () => {
  openai = await startFakeOpenAI();
  vi.stubEnv('DEVFOLIO_PROVIDER', undefined);
  browser = (url) => void openai.openPage(url);
  openai.replies['/v1/responses'] = {
    status: 200,
    events: [{ type: 'response.output_text.delta', delta: 'OK' }, { type: 'response.completed', response: {} }],
  };
});

afterEach(() => openai.close());

async function openChatGPTStep() {
  const wizard = render(<SetupWizard onComplete={() => {}} onCancel={() => {}} />);
  // Long lines wrap inside the box
  const screen = () => (wizard.lastFrame() ?? '').replace(/[\s\u2502]+/g, ' ');
  const see = (text: string) => vi.waitFor(() => expect(screen()).toContain(text));
  const press = async (key: string) => {
    // Ink attaches a new screen's key handler just after drawing it
    await new Promise((resolve) => setTimeout(resolve, 20));
    wizard.stdin.write(key);
  };
  await press(ENTER);
  await see('> ChatGPT');
  await press(ENTER);
  await see('Use Your ChatGPT Plan');
  return { see, press, wizard };
}

it('signs in, tests the plan and makes it the chosen provider', async () => {
  const { see, press } = await openChatGPTStep();
  await press(ENTER);
  await see("You're using your ChatGPT plan");
  await see('https://chatgpt.com/settings/usage');
  expect(process.env.DEVFOLIO_PROVIDER).toBe('chatgpt');
});

it('explains a free account and lets the user go back to ChatGPT', async () => {
  openai.replies['/api/accounts/oauth/token'] = { status: 400, body: { error: 'invalid_grant' } };
  const { see, press } = await openChatGPTStep();
  await press(ENTER);
  await see("Free accounts can't be used");
  expect(process.env.DEVFOLIO_PROVIDER).toBeUndefined();
  await press(ENTER);
  await see('New account');
});

it('shows the address while waiting, and Esc cancels', async () => {
  browser = () => {};
  const { see, press } = await openChatGPTStep();
  await press(ENTER);
  await see('https://auth.openai.com/api/accounts/authorize');
  await press(ESC);
  await see('Use Your ChatGPT Plan');
  expect(isSignedIn()).toBe(false);
});

it('signs out', async () => {
  writeCredentials({
    hostId: 'urn:uuid:1', clientId: 'oaiapp_1', email: 'ada@example.com',
    session: { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 },
  });
  const { see, press } = await openChatGPTStep();
  await see('Signed in as: ada@example.com');
  await press('o');
  await see('Signed out.');
  expect(isSignedIn()).toBe(false);
});

it('starts a new sign-in after ChatGPT rejected the current one', async () => {
  writeCredentials({
    hostId: 'urn:uuid:1', clientId: 'oaiapp_1', email: 'ada@example.com',
    session: { accessToken: 'a', refreshToken: 'r', expiresAt: Date.now() + 3_600_000 },
  });
  const accepted = openai.replies['/v1/responses'];
  openai.replies['/v1/responses'] = { status: 401, body: { detail: 'Unauthorized' } };
  const { see, press } = await openChatGPTStep();
  await see('[Enter] Use this account');
  await press(ENTER);
  await see('no longer accepts this sign-in');

  openai.replies['/v1/responses'] = accepted;
  await press(ENTER);
  await see('[Enter] Continue with ChatGPT');
  await press(ENTER);
  await see("You're using your ChatGPT plan");
  expect(readCredentials().session?.accessToken).toBe('access_1');
});

it('says so when the settings cannot be saved', async () => {
  // A folder in place of the file can't be written, whoever runs the test
  mkdirSync(getEnvPath(), { recursive: true });
  const { see, press } = await openChatGPTStep();
  await press(ENTER);
  await see('Could not save to');
  expect(process.env.DEVFOLIO_PROVIDER).toBeUndefined();
});

it('treats a damaged sign-in file as signed out', () => {
  writeCredentials({ hostId: 'urn:uuid:1' });
  for (const text of ['null', '[]', '"x"', '{']) {
    writeFileSync(getCredentialsPath(), text);
    expect(isSignedIn()).toBe(false);
    expect(readCredentials().hostId).toMatch(/^urn:uuid:/);
  }
});

it('makes an existing settings file private', () => {
  mkdirSync(join(openai.home, '.devfolio'));
  writeFileSync(getEnvPath(), 'GROQ_API_KEY=x\n');
  chmodSync(getEnvPath(), 0o644);
  saveProvider('groq', { GROQ_API_KEY: 'y' });
  expect(statSync(getEnvPath()).mode & 0o777).toBe(0o600);
});

it('closes every box at the right edge', async () => {
  const { wizard } = await openChatGPTStep();
  const box = (wizard.lastFrame() ?? '').split('\n').filter((line) => /^[\u2500-\u257F]/.test(line));
  expect(box.length).toBeGreaterThan(5);
  for (const line of box) expect(line).toMatch(/^.{59}[\u2500-\u257F]$/);
});
