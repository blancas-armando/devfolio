import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getPulseConfig, updatePulseConfig } from '../db/config.js';
import { findNewVersion } from './updateCheck.js';

const NEXT_DAY = 25 * 60 * 60 * 1000;
const npm = vi.fn<typeof fetch>();
let settingsFile: string;

const npmHas = (version: unknown): void => {
  npm.mockImplementation(async () => Response.json({ version }));
};

beforeEach(() => {
  const home = mkdtempSync(join(tmpdir(), 'devfolio-update-'));
  mkdirSync(join(home, '.devfolio'));
  settingsFile = join(home, '.devfolio', 'config.json');
  vi.stubEnv('HOME', home);
  vi.stubEnv('CI', '');
  vi.stubEnv('NO_UPDATE_NOTIFIER', '');
  vi.stubGlobal('fetch', npm.mockReset());
  vi.useFakeTimers({ now: new Date('2026-12-01T12:00:00Z'), toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('asks npm once a day and remembers the answer in between', async () => {
  npmHas('1.10.0');
  expect(await findNewVersion('1.9.0')).toBe('1.10.0');
  expect(await findNewVersion('1.9.0')).toBe('1.10.0');
  expect(await findNewVersion('1.10.0')).toBeNull();
  expect(npm).toHaveBeenCalledTimes(1);

  vi.setSystemTime(Date.now() + NEXT_DAY);
  npmHas('1.11.0');
  expect(await findNewVersion('1.9.0')).toBe('1.11.0');
  expect(npm).toHaveBeenCalledTimes(2);
});

it.each([
  ['1.9.0', '1.10.0', null],
  ['1.9.0', '1.9.0', null],
  ['2.0.0-beta.1', '1.9.0', null],
  ['2.0.0', '2.0.0-beta.1', '2.0.0'],
  ['2.0.0\u001b[2J', '1.0.0', null],
  [undefined, '1.0.0', null],
])('with %j on npm and %s installed, offers %s', async (latest, current, expected) => {
  npmHas(latest);
  expect(await findNewVersion(current)).toBe(expected);
});

it('stays silent when npm fails, and leaves it alone until the next day', async () => {
  npm.mockRejectedValue(new Error('offline'));
  expect(await findNewVersion('1.0.0')).toBeNull();
  expect(await findNewVersion('1.0.0')).toBeNull();
  expect(npm).toHaveBeenCalledTimes(1);

  vi.setSystemTime(Date.now() + NEXT_DAY);
  npm.mockResolvedValue(new Response('', { status: 503 }));
  expect(await findNewVersion('1.0.0')).toBeNull();
});

it.each(['NO_UPDATE_NOTIFIER', 'CI'])('asks nothing when %s is set', async name => {
  vi.stubEnv(name, '1');
  expect(await findNewVersion('1.0.0')).toBeNull();
  expect(npm).not.toHaveBeenCalled();
});

it('keeps the other settings, and never replaces a settings file with a mistake in it', async () => {
  npmHas('1.2.0');
  updatePulseConfig({ vixThreshold: 33 });
  await findNewVersion('1.0.0');
  expect(getPulseConfig().vixThreshold).toBe(33);

  const mistake = '{ "pulse": { "vixThreshold": 33, } }';
  writeFileSync(settingsFile, mistake);
  npm.mockClear();
  expect(await findNewVersion('1.0.0')).toBeNull();
  expect(readFileSync(settingsFile, 'utf-8')).toBe(mistake);
  expect(npm).not.toHaveBeenCalled();
});
