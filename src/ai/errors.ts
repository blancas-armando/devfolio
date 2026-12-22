/**
 * User-facing errors for AI provider failures
 */

import { getRetryAfter } from './retry.js';
import { PROVIDER_LABELS, type ProviderName } from './providers/types.js';

/** Its message is written for the user and safe to show as is */
export class AIProviderError extends Error {
  override readonly name = 'AIProviderError';
}

/** A screen full of market data shouldn't wait longer than this for a sentence from the AI */
export const SHORT_ANSWER_TIMEOUT_MS = 10_000;

/** What to show in place of an AI text that didn't arrive */
export function explainMissingAnswer(error: unknown): string {
  if (error instanceof AIProviderError) return error.message;
  if (error instanceof Error && error.name === 'TimeoutError') return 'The AI took too long to answer. Try again in a minute.';
  return 'No AI answer this time. Try again in a minute.';
}

const formatWait = (seconds: number): string =>
  seconds < 90 ? `${Math.ceil(seconds)} seconds` : seconds < 5400 ? `${Math.ceil(seconds / 60)} minutes` : `${Math.ceil(seconds / 3600)} hours`;

export const MANAGE_USAGE_URL = 'https://chatgpt.com/settings/usage';

const CHATGPT_PLAN_ERRORS: Record<string, string> = {
  subscription_sharing_user_not_eligible:
    "This ChatGPT account's plan can't be used in other apps. Type \"setup\" to use another account or provider.",
  subscription_sharing_usage_limit_exceeded:
    `You reached a ChatGPT usage limit. See when it resets or change DevFolio's limit at ${MANAGE_USAGE_URL}`,
};

/**
 * Turn failures the user can act on into plain messages, and leave the rest as they are
 */
export function explainChatGPTError(error: unknown): unknown {
  if (error instanceof AIProviderError) return error;

  const { status, code } = error as { status?: number; code?: string };
  if (code && code in CHATGPT_PLAN_ERRORS) return new AIProviderError(CHATGPT_PLAN_ERRORS[code]);
  if (status === 401) {
    return new AIProviderError('ChatGPT no longer accepts this sign-in. Type "setup" to sign in again.');
  }
  if (status === 403) {
    return new AIProviderError('ChatGPT does not allow this request for your account or region.');
  }
  return error;
}

export function signInAgainError(): AIProviderError {
  return new AIProviderError(
    'Your ChatGPT sign-in has ended. Type "setup" to sign in again or choose another provider.'
  );
}

export function noProviderError(): AIProviderError {
  return new AIProviderError("AI features need a paid ChatGPT plan or an API key. Groq's key is free.");
}

/**
 * Explain a provider failure in terms of what the user can do about it
 */
export function describeProviderError(provider: ProviderName, error: unknown): AIProviderError {
  if (error instanceof AIProviderError) return error;

  const label = PROVIDER_LABELS[provider];
  const { status, code, message, error: body } = error as {
    status?: number; code?: string; message?: string; error?: { error?: { message?: string } };
  };
  // Groq's library puts the whole JSON answer in the message
  const detail = body?.error?.message ?? message ?? String(error);

  if (status === 401) {
    return new AIProviderError(`${label} rejected this API key.`);
  }
  if (status === 403) {
    return new AIProviderError(`This ${label} key doesn't have permission to use the model: ${detail}`);
  }
  if (code === 'insufficient_quota' || /credit balance/i.test(detail)) {
    return new AIProviderError(
      `Your ${label} account has no API credit. Add some in its billing settings; a chat subscription is billed separately.`
    );
  }
  if (status === 429) {
    const seconds = getRetryAfter(error);
    return new AIProviderError(`${label} limit reached. Try again in ${seconds ? formatWait(seconds) : 'a minute'}.`);
  }
  if (status === 413) {
    return new AIProviderError(`This is too long for your ${label} plan's limit.`);
  }
  if (/fetch failed|connection error/i.test(detail)) {
    return new AIProviderError(
      provider === 'ollama'
        ? 'Could not reach Ollama. Start it with "ollama serve" and try again.'
        : `Could not reach ${label}. Check your internet connection.`
    );
  }
  return new AIProviderError(`${label} request failed: ${detail}`);
}
