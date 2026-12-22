/**
 * ChatGPT step of the setup wizard: sign in, switch account or sign out
 */

import React, { useEffect, useRef, useState } from 'react';
import { Box as InkBox, Text, useInput } from 'ink';
import { palette } from '../design/tokens.js';
import { readCredentials, signOut } from '../ai/chatgpt/credentials.js';
import { signInWithChatGPT } from '../ai/chatgpt/signIn.js';
import { describeProviderError } from '../ai/errors.js';
import { Row, WizardScreen } from './WizardScreen.js';

interface ChatGPTSignInProps {
  onSignedIn: () => void;
  onError: (message: string) => void;
  onBack: () => void;
}

export function ChatGPTSignIn({ onSignedIn, onError, onBack }: ChatGPTSignInProps): React.ReactElement {
  const [status, setStatus] = useState<'menu' | 'waiting' | 'signingOut'>('menu');
  const [url, setUrl] = useState('');
  const [notice, setNotice] = useState('');
  const attempt = useRef<AbortController | null>(null);
  const { email, session, clientId } = readCredentials();

  useEffect(() => () => attempt.current?.abort(), []);

  useInput((input, key) => {
    if (status === 'waiting') {
      if (key.escape) attempt.current?.abort();
    } else if (status === 'menu') {
      if (key.escape) onBack();
      else if (key.return && session) onSignedIn();
      else if (key.return) void startSignIn(false);
      else if (input === 'n' && !session && clientId) void startSignIn(true);
      else if (input === 'o' && session) void startSignOut();
    }
  });

  async function startSignIn(useAnotherAccount: boolean): Promise<void> {
    const controller = new AbortController();
    attempt.current = controller;
    setNotice('');
    setStatus('waiting');
    try {
      await signInWithChatGPT({ onUrl: setUrl, useAnotherAccount, signal: controller.signal });
      onSignedIn();
    } catch (error) {
      if (controller.signal.aborted) setStatus('menu');
      else onError(describeProviderError('chatgpt', error).message);
    }
  }

  async function startSignOut(): Promise<void> {
    setStatus('signingOut');
    try {
      const confirmed = await signOut();
      setNotice(confirmed
        ? 'Signed out.'
        : 'Signed out here, but OpenAI did not confirm it. Disconnect DevFolio in ChatGPT under Settings > Security and login.');
      setStatus('menu');
    } catch (error) {
      onError(describeProviderError('chatgpt', error).message);
    }
  }

  if (status === 'waiting') {
    return (
      <InkBox flexDirection="column">
        <WizardScreen title="Waiting for ChatGPT..." hints={[['Esc', 'Cancel']]}>
          <Row>Approve DevFolio in the page that opened in your browser.</Row>
        </WizardScreen>
        <Text color={palette.textTertiary}>No page? Open this address on this computer:</Text>
        <Text color={palette.info}>{url}</Text>
      </InkBox>
    );
  }

  const hints: Array<[string, string]> = [['Enter', session ? 'Use this account' : 'Continue with ChatGPT']];
  if (session) hints.push(['o', 'Sign out']);
  else if (clientId) hints.push(['n', 'New account']);
  hints.push(['Esc', 'Back']);

  return (
    <InkBox flexDirection="column">
      <WizardScreen title="Use Your ChatGPT Plan" hints={hints}>
        <Row>No API key needed. Free ChatGPT accounts don't work.</Row>
        <Row>AI requests count toward your plan's limits.</Row>
        <Row />
        <Row>To answer you, DevFolio sends OpenAI your questions,</Row>
        <Row>chat history, watchlist and portfolio. Your sign-in is</Row>
        <Row>stored only on this computer.</Row>
        {email && (
          <>
            <Row />
            <Row>{session ? 'Signed in as' : 'Last used'}: <Text color={palette.info}>{email}</Text></Row>
          </>
        )}
      </WizardScreen>
      <Text color={palette.textTertiary}>{status === 'signingOut' ? 'Signing out...' : notice}</Text>
    </InkBox>
  );
}
