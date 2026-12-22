/**
 * DevFolio - Ink TUI Entry Point
 *
 * React/Ink-based terminal user interface with setup wizard.
 */

import React, { useState, useCallback, useEffect } from 'react';
import { render, useApp, useInput } from 'ink';
import { startMonitor, stopMonitor } from './alerts/monitor.js';
import { closeDb } from './db/index.js';
import { App } from './app/App.js';
import { answerArgs, COMMAND_HINT } from './app/args.js';
import { loadEnv } from './app/env.js';
import { SetupWizard } from './setup/SetupWizard.js';
import { resetAIClient } from './ai/client.js';
import { findNewVersion } from './services/updateCheck.js';
import { version } from './version.js';

const args = process.argv.slice(2);
const answer = answerArgs(args, version);
if (answer) {
  console.log(answer);
  process.exit(0);
}
if (args.some(arg => !arg.startsWith('-'))) console.log(COMMAND_HINT);

loadEnv();

// Check for interactive terminal
if (!process.stdin.isTTY) {
  console.error('DevFolio requires an interactive terminal.');
  console.error('Please run this command in a terminal that supports TTY mode.');
  process.exit(1);
}

// Handle cleanup
process.on('exit', () => {
  stopMonitor();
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
  const [newVersion, setNewVersion] = useState<string | null>(null);
  const { exit } = useApp();

  useEffect(() => {
    void findNewVersion(version).then(setNewVersion);
  }, []);

  // The app cancels a running command first; the wizard just quits
  useInput((input, key) => {
    if (key.ctrl && input === 'c') exit();
  }, { isActive: showWizard });

  const handleComplete = useCallback(() => {
    resetAIClient();
    setShowWizard(false);
  }, []);

  if (showWizard) {
    return <SetupWizard onComplete={handleComplete} onCancel={() => setShowWizard(false)} />;
  }

  return <App version={version} newVersion={newVersion} onSetup={() => setShowWizard(true)} />;
}

// Render the Ink app
const { waitUntilExit } = render(<EntryPoint />, { exitOnCtrlC: false });

startMonitor();

// Wait for exit
waitUntilExit().then(() => {
  closeDb();
  process.exit(0);
}).catch((error) => {
  console.error('Fatal error:', error);
  closeDb();
  process.exit(1);
});
