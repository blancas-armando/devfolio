/**
 * The whole path from a price to a webhook, with a real database and a listener on this computer
 */

import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Quote } from '../types/index.js';

const { getQuotes, getEventsCalendar } = vi.hoisted(() => ({ getQuotes: vi.fn(), getEventsCalendar: vi.fn() }));
vi.mock('../services/market.js', () => ({ getQuotes, getEventsCalendar }));

process.env.HOME = mkdtempSync(join(tmpdir(), 'devfolio-alerts-'));
const { closeDb, getDb } = await import('../db/index.js');
const { addToWatchlist } = await import('../db/watchlist.js');
const { checkAlerts, startMonitor, stopMonitor } = await import('./monitor.js');
const { getAlerts } = await import('./store.js');
const { addWebhook, getWebhooks, removeWebhook } = await import('./webhook.js');

const quote = (symbol: string, price: number, previousClose: number): Quote => ({
  symbol, price, change: price - previousClose, changePercent: (price / previousClose - 1) * 100, volume: 1,
});

describe('alerts to a webhook', () => {
  const received: string[] = [];
  const messages: string[] = [];
  let server: Server;
  let address: string;

  beforeAll(async () => {
    server = createServer((request, response) => {
      let body = '';
      request.on('data', chunk => { body += chunk; });
      request.on('end', () => {
        const { alert } = JSON.parse(body);
        received.push(alert.title);
        messages.push(alert.message);
        response.end();
      });
    });
    await new Promise<void>(resolve => { server.listen(0, '127.0.0.1', resolve); });
    address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`;
    addToWatchlist(['AAA', 'BBB']);
  });

  afterAll(() => {
    stopMonitor();
    server.close();
    closeDb();
  });

  beforeEach(() => {
    received.length = 0;
    messages.length = 0;
    getAlerts(); // Creates the table
    getDb().exec('DELETE FROM alerts; DELETE FROM webhooks;');
    getQuotes.mockReset().mockResolvedValue([]);
    getEventsCalendar.mockReset().mockResolvedValue({ earnings: [], dividends: [], asOfDate: new Date() });
  });

  it('sends one message for a drop, and none when checked again', async () => {
    addWebhook(address);
    getQuotes.mockResolvedValue([quote('AAA', 94, 100)]);

    startMonitor();
    await vi.waitFor(() => expect(received).toEqual(['AAA down 6.0%']));

    getQuotes.mockResolvedValue([quote('AAA', 92, 100)]);
    await checkAlerts();
    expect(received).toHaveLength(1);
  });

  it('reports a second stock and the next day too', async () => {
    addWebhook(address);
    getQuotes.mockResolvedValue([quote('AAA', 94, 100)]);
    await checkAlerts();
    getQuotes.mockResolvedValue([quote('AAA', 94, 100), quote('BBB', 45, 50)]);
    await checkAlerts();
    getQuotes.mockResolvedValue([quote('AAA', 85, 94)]);
    await checkAlerts();

    expect(received).toEqual(['AAA down 6.0%', 'BBB down 10.0%', 'AAA down 9.6%']);
  });

  it("names the day of a move that wasn't today", async () => {
    vi.useFakeTimers({ now: new Date('2026-12-20T15:00:00Z'), toFake: ['Date'] }); // A Sunday
    try {
      addWebhook(address);
      const session = { priceTime: new Date('2026-12-18T21:00:00Z'), timeZone: 'America/New_York' };
      getQuotes.mockResolvedValue([{ ...quote('AAA', 94, 100), ...session }]);
      await checkAlerts();
      vi.setSystemTime(new Date('2026-12-18T21:05:00Z'));
      getQuotes.mockResolvedValue([{ ...quote('BBB', 45, 50), ...session }]);
      await checkAlerts();
    } finally {
      vi.useRealTimers();
    }

    expect(messages).toEqual(['AAA was down 6.00% at the Fri close, $94.00', 'BBB is down 10.00% today at $45.00']);
  });

  it('ignores prices saved before an outage', async () => {
    addWebhook(address);
    getQuotes.mockResolvedValue([{ ...quote('AAA', 94, 100), cachedAt: new Date() }]);
    await checkAlerts();
    expect(received).toEqual([]);
  });

  it('asks for no prices without a webhook', async () => {
    await checkAlerts();
    expect(getQuotes).not.toHaveBeenCalled();
  });

  it('accepts only web addresses, each of them once', () => {
    expect(() => addWebhook('file:///etc/passwd')).toThrow('must start with http');
    expect(() => addWebhook('nonsense')).toThrow('must start with http');

    const { id } = addWebhook(address);
    expect(() => addWebhook(address)).toThrow(`already there as #${id}`);
    expect(getWebhooks()).toHaveLength(1);
    expect(removeWebhook(id)).toBe(true);
  });
});
