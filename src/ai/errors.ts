/**
 * User-facing errors for AI provider failures
 */

import { PROVIDER_LABELS, type ProviderName } from './providers/types.js';

/** Its message is written for the user and safe to show as is */
export class AIProviderError extends Error {
  override readonly name = 'AIProviderError';
}

export function noProviderError(): AIProviderError {
  return new AIProviderError("AI features need a key. Groq's is free.");
}

/**
 * Explain a provider failure in terms of what the user can do about it
 */
export function describeProviderError(provider: ProviderName, error: unknown): AIProviderError {
  const label = PROVIDER_LABELS[provider];
  const { status, code, message } = error as { status?: number; code?: string; message?: string };
  const detail = message ?? String(error);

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
    return new AIProviderError(`${label} rate limit reached. Wait a moment and try again.`);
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
