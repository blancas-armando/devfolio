/**
 * Provider Configuration and Validation
 *
 * Defines supported AI providers and validates API keys
 */

import { createProvider } from '../ai/client.js';
import { describeProviderError } from '../ai/errors.js';
import type { ProviderName } from '../ai/providers/types.js';

export interface ProviderInfo {
  id: ProviderName;
  name: string;
  description: string;
  envKey: string;
  signupUrl: string;
  keyPattern: RegExp;
  keyHint: string;
}

/** Signs in through the browser, so it has no key to enter */
const CHATGPT: Pick<ProviderInfo, 'id' | 'name' | 'description'> = {
  id: 'chatgpt',
  name: 'ChatGPT',
  description: 'Use your paid plan, no key needed',
};

/** Providers set up with a key or address */
export const PROVIDERS: ProviderInfo[] = [
  {
    id: 'groq',
    name: 'Groq',
    description: 'Fast open models (free tier)',
    envKey: 'GROQ_API_KEY',
    signupUrl: 'https://console.groq.com/keys',
    keyPattern: /^gsk_\S{10,}$/,
    keyHint: 'Starts with gsk_',
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT models',
    envKey: 'OPENAI_API_KEY',
    signupUrl: 'https://platform.openai.com/api-keys',
    keyPattern: /^sk-(?!ant-)\S{10,}$/,
    keyHint: 'Starts with sk-',
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    description: 'Claude models',
    envKey: 'ANTHROPIC_API_KEY',
    signupUrl: 'https://console.anthropic.com',
    keyPattern: /^sk-ant-\S{10,}$/,
    keyHint: 'Starts with sk-ant-',
  },
  {
    id: 'ollama',
    name: 'Ollama (Local)',
    description: 'Run models locally (no key needed)',
    envKey: 'OLLAMA_URL',
    signupUrl: 'https://ollama.ai',
    keyPattern: /^https?:\/\/.+/,
    keyHint: 'URL like http://localhost:11434',
  },
];

/** Everything setup offers, in display order */
export const SETUP_OPTIONS = [CHATGPT, ...PROVIDERS];

/**
 * Get provider info by ID
 */
export function getProvider(id: string): ProviderInfo | undefined {
  return PROVIDERS.find(p => p.id === id);
}

/**
 * Validate API key format
 */
export function validateKeyFormat(providerId: string, key: string): boolean {
  const provider = getProvider(providerId);
  if (!provider) return false;

  return provider.keyPattern.test(key);
}

/**
 * Send a tiny request through the provider the app will use, so a key only
 * passes setup if it can really answer (valid, funded, allowed to use the model)
 */
export async function testProviderConnection(
  providerId: ProviderName,
  apiKey: string
): Promise<{ success: boolean; error?: string }> {
  const provider = createProvider(providerId, { apiKey, baseUrl: apiKey });
  try {
    await provider.complete({ messages: [{ role: 'user', content: 'Say OK' }], maxTokens: 16 });
    return { success: true };
  } catch (error) {
    return { success: false, error: describeProviderError(providerId, error).message };
  }
}
