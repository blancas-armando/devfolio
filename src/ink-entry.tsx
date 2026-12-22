/**
 * DevFolio - Ink TUI Entry Point
 *
 * React/Ink-based terminal user interface with setup wizard.
 */

import React, { useState, useCallback } from 'react';
import { render } from 'ink';
import { config } from 'dotenv';
import { join } from 'path';
import { homedir } from 'os';
import { existsSync } from 'fs';
import { closeDb } from './db/index.js';
import { App } from './app/App.js';
import { SetupWizard } from './setup/SetupWizard.js';
import { resetAIClient } from './ai/client.js';

function loadEnv(): void {
  // Keys saved by setup win, so setup always works even with an old key in the shell
  const userEnvPath = join(homedir(), '.devfolio', '.env');
  if (existsSync(userEnvPath)) {
    config({ path: userEnvPath, override: true });
  }
  // A .env in the current directory only fills in what's still missing
  config();
}

// Load initial environment
loadEnv();

// Check for interactive terminal
if (!process.stdin.isTTY) {
  console.error('DevFolio requires an interactive terminal.');
  console.error('Please run this command in a terminal that supports TTY mode.');
  process.exit(1);
}

// Handle cleanup
process.on('exit', () => {
  closeDb();
});

process.on('SIGINT', () => {
  closeDb();
  process.exit(0);
});

/**
 * Switches between the app and the setup wizard it opens
 */
function EntryPoint(): React.ReactElement {
  const [showWizard, setShowWizard] = useState(false);

  const handleComplete = useCallback(() => {
    resetAIClient();
    setShowWizard(false);
  }, []);

  if (showWizard) {
    return <SetupWizard onComplete={handleComplete} onCancel={() => setShowWizard(false)} />;
  }

  return <App onSetup={() => setShowWizard(true)} />;
}

// Render the Ink app
const { waitUntilExit } = render(<EntryPoint />);

// Wait for exit
waitUntilExit().then(() => {
  closeDb();
  process.exit(0);
}).catch((error) => {
  console.error('Fatal error:', error);
  closeDb();
  process.exit(1);
});
