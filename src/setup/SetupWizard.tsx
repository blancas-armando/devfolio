/**
 * Setup Wizard Component
 *
 * Interactive multi-step wizard for configuring DevFolio
 */

import React, { useState } from 'react';
import { Text, useInput } from 'ink';
import { PanelRow } from '../components/core/Panel/index.js';
import { WrappedText } from '../components/output/WrappedText.js';
import { palette } from '../design/tokens.js';
import { ChatGPTSignIn } from './ChatGPTSignIn.js';
import { PROVIDERS, SETUP_OPTIONS, testProviderConnection, validateKeyFormat } from './providers.js';
import { MANAGE_USAGE_URL } from '../ai/errors.js';
import type { ProviderName } from '../ai/providers/types.js';
import { saveProvider, getEnvPath } from './envWriter.js';
import { Row, WizardScreen } from './WizardScreen.js';

type WizardStep = 'welcome' | 'provider' | 'chatgpt' | 'apikey' | 'testing' | 'complete' | 'error';

interface SetupWizardProps {
  onComplete: () => void;
  onCancel: () => void;
}

export function SetupWizard({ onComplete, onCancel }: SetupWizardProps): React.ReactElement {
  const [step, setStep] = useState<WizardStep>('welcome');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedProvider, setSelectedProvider] = useState<ProviderName | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [error, setError] = useState<string | null>(null);

  function showError(message: string): void {
    setError(message);
    setStep('error');
  }

  useInput((input, key) => {
    if (step === 'welcome') {
      if (key.return) {
        setStep('provider');
      } else if (key.escape) {
        onCancel();
      }
    } else if (step === 'provider') {
      if (key.upArrow) {
        setSelectedIndex(i => Math.max(0, i - 1));
      } else if (key.downArrow) {
        setSelectedIndex(i => Math.min(SETUP_OPTIONS.length - 1, i + 1));
      } else if (key.return) {
        const provider = SETUP_OPTIONS[selectedIndex];
        setSelectedProvider(provider.id);
        setApiKey(provider.id === 'ollama' ? 'http://localhost:11434' : '');
        setStep(provider.id === 'chatgpt' ? 'chatgpt' : 'apikey');
      } else if (key.escape) {
        setStep('welcome');
      }
    } else if (step === 'apikey') {
      if (key.return && apiKey.length > 0) {
        handleTestConnection();
      } else if (key.escape) {
        setApiKey('');
        setStep('provider');
      } else if (key.backspace || key.delete) {
        setApiKey(k => k.slice(0, -1));
      } else if (input && !key.ctrl && !key.meta) {
        // Pasted keys often bring a line break or space along
        setApiKey(k => k + input.replace(/\s/g, ''));
      }
    } else if (step === 'complete') {
      if (key.return) {
        onComplete();
      }
    } else if (step === 'error') {
      if (key.return) {
        setError(null);
        setStep(selectedProvider === 'chatgpt' ? 'chatgpt' : 'apikey');
      } else if (key.escape) {
        setError(null);
        setStep('provider');
      }
    }
  });

  async function handleTestConnection() {
    if (!selectedProvider) return;

    // Validate format first
    if (!validateKeyFormat(selectedProvider, apiKey)) {
      const provider = PROVIDERS.find(p => p.id === selectedProvider);
      showError(`That doesn't look right for ${provider?.name}. ${provider?.keyHint}`);
      return;
    }

    await testAndSave(selectedProvider);
  }

  async function testAndSave(id: ProviderName) {
    setStep('testing');

    const result = await testProviderConnection(id, apiKey);
    if (!result.success) {
      showError(result.error || 'Connection failed');
      return;
    }

    try {
      const provider = PROVIDERS.find(p => p.id === id);
      saveProvider(id, provider && { [provider.envKey]: apiKey });
      setStep('complete');
    } catch {
      showError(`Could not save to ${getEnvPath()}. Check that you can write to that folder.`);
    }
  }

  if (step === 'welcome') {
    return (
      <WizardScreen title="DevFolio Setup" hints={[['Enter', 'Continue'], ['Esc', 'Back']]}>
        <Row>Welcome! Let's configure your AI provider.</Row>
        <Row />
        <Row>DevFolio uses AI for market analysis, research, and</Row>
        <Row>natural language queries. Use your paid ChatGPT plan,</Row>
        <Row>or an API key from a provider.</Row>
        <Row />
        <Row><Text color={palette.positive}>No paid plan?</Text> Groq's API key is free.</Row>
      </WizardScreen>
    );
  }

  if (step === 'provider') {
    const nameWidth = Math.max(...SETUP_OPTIONS.map(option => option.name.length)) + 2;
    return (
      <WizardScreen title="Select AI Provider" hints={[['Enter', 'Select'], ['Up/Down', 'Move'], ['Esc', 'Back']]}>
        {SETUP_OPTIONS.map((option, i) => (
          <Row key={option.id}>
            <Text color={i === selectedIndex ? palette.accent : palette.text}>
              {i === selectedIndex ? '> ' : '  '}{option.name.padEnd(nameWidth)}
            </Text>
            <Text color={palette.textTertiary}>{option.description}</Text>
          </Row>
        ))}
      </WizardScreen>
    );
  }

  if (step === 'chatgpt') {
    return (
      <ChatGPTSignIn
        onSignedIn={() => testAndSave('chatgpt')}
        onError={showError}
        onBack={() => setStep('provider')}
      />
    );
  }

  if (step === 'apikey') {
    const provider = PROVIDERS.find(p => p.id === selectedProvider);
    const isOllama = selectedProvider === 'ollama';
    // Keys can run past 160 characters, so cap the mask to stay inside the box
    const displayedKey = isOllama
      ? apiKey
      : apiKey.slice(0, 8) + '*'.repeat(Math.min(24, Math.max(0, apiKey.length - 8)));

    return (
      <WizardScreen
        title={`Enter ${provider?.name} ${isOllama ? 'URL' : 'API Key'}`}
        hints={[['Enter', 'Test connection'], ['Esc', 'Back']]}
      >
        <Row>
          {isOllama ? 'Install it from' : 'Get your key at'}: <Text color={palette.info}>{provider?.signupUrl}</Text>
        </Row>
        <Row color={palette.textTertiary}>{provider?.keyHint}</Row>
        <Row />
        <Row>
          {isOllama ? 'URL' : 'Key'}: {displayedKey || '_'}<Text color={palette.accent} bold>|</Text>
        </Row>
      </WizardScreen>
    );
  }

  if (step === 'testing') {
    return (
      <WizardScreen title="Testing Connection..." titleColor={palette.info}>
        <Row color={palette.textTertiary}>Sending a small test request...</Row>
      </WizardScreen>
    );
  }

  if (step === 'error') {
    return (
      <WizardScreen
        title="Setup Is Not Finished"
        titleColor={palette.negative}
        hints={[['Enter', 'Try again'], ['Esc', 'Change provider']]}
      >
        <PanelRow><WrappedText text={error ?? ''} color={palette.negative} /></PanelRow>
      </WizardScreen>
    );
  }

  const isChatGPT = selectedProvider === 'chatgpt';
  return (
    <WizardScreen title="Setup Complete!" titleColor={palette.positive} hints={[['Enter', 'Back to DevFolio']]}>
      <Row>
        Provider: <Text color={palette.info}>{SETUP_OPTIONS.find(p => p.id === selectedProvider)?.name}</Text>
      </Row>
      <Row>
        {isChatGPT ? 'Manage usage' : 'Config saved to'}:{' '}
        <Text color={palette.textTertiary}>{isChatGPT ? MANAGE_USAGE_URL : getEnvPath()}</Text>
      </Row>
      <Row />
      <Row color={palette.positive}>{isChatGPT ? "You're using your ChatGPT plan." : "You're all set!"}</Row>
    </WizardScreen>
  );
}
