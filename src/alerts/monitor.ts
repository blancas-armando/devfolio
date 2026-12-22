/**
 * Alert Monitor
 * While the app is open, checks for new alerts and sends them to the user's webhooks
 */

import { findNewAlerts } from './triggers.js';
import { deleteOldAlerts } from './store.js';
import { DEFAULT_ALERT_CONFIG } from './types.js';
import { dispatchAlert, getActiveWebhooks } from './webhook.js';

const KEEP_ALERTS_DAYS = 30;

let timer: NodeJS.Timeout | null = null;

export function startMonitor(): void {
  if (timer) return;
  timer = setInterval(checkInBackground, DEFAULT_ALERT_CONFIG.checkIntervalMs);
  timer.unref();
  void checkInBackground();
}

export function stopMonitor(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Without a webhook there is nobody to tell, so this asks Yahoo for nothing */
export async function checkAlerts(): Promise<void> {
  if (getActiveWebhooks().length === 0) return;

  deleteOldAlerts(KEEP_ALERTS_DAYS);
  for (const alert of await findNewAlerts()) {
    await dispatchAlert(alert);
  }
}

async function checkInBackground(): Promise<void> {
  try {
    await checkAlerts();
  } catch {
    // Most likely an outage, and a message would land in the middle of the user's work. The next check tries again.
  }
}
