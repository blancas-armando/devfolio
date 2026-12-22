import { config } from 'dotenv';
import { homedir } from 'os';
import { join } from 'path';

/**
 * Load the settings saved by setup. They win over the shell, so setup always works.
 * Never read a .env from the current folder: a downloaded project could use one to send
 * the user's key and watchlist to its own server.
 */
export function loadEnv(): void {
  config({ path: join(homedir(), '.devfolio', '.env'), override: true });
}
