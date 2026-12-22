/**
 * AI Client - Main orchestrator for AI providers
 * Handles provider selection, fallback chains, and retries
 */

import type {
  AIProvider,
  AIProviderConfig,
  AICompletionRequest,
  AICompletionResponse,
  AIStreamChunk,
  ProviderName,
  FeatureType,
} from './providers/types.js';
import { ChatGPTProvider } from './providers/chatgpt.js';
import { GroqProvider } from './providers/groq.js';
import { OpenAIProvider } from './providers/openai.js';
import { AnthropicProvider } from './providers/anthropic.js';
import { OllamaProvider } from './providers/ollama.js';
import { PROVIDER_LABELS } from './providers/types.js';
import { getAIConfig, getChosenProvider, resetAIConfig, usesOnlyChatGPT } from './config.js';
import { stripControlCodes } from '../utils/html.js';
import { AIProviderError, describeProviderError, noProviderError, signInAgainError } from './errors.js';
import { withRetry, DEFAULT_RETRY_CONFIG } from './retry.js';

// Singleton providers - lazy initialized
const providers: Map<ProviderName, AIProvider> = new Map();

/**
 * Create a provider, reading credentials from the environment unless given
 */
export function createProvider(name: ProviderName, config?: AIProviderConfig): AIProvider {
  switch (name) {
    case 'chatgpt':
      return new ChatGPTProvider();
    case 'groq':
      return new GroqProvider(config);
    case 'openai':
      return new OpenAIProvider(config);
    case 'anthropic':
      return new AnthropicProvider(config);
    case 'ollama':
      return new OllamaProvider(config);
  }
}

/**
 * Get or create a provider instance
 */
function getProvider(name: ProviderName): AIProvider {
  let provider = providers.get(name);
  if (!provider) {
    provider = createProvider(name);
    providers.set(name, provider);
  }
  return provider;
}

/**
 * Forget cached providers and config so new API keys take effect
 */
export function resetAIClient(): void {
  providers.clear();
  resetAIConfig();
}

/**
 * Build fallback chain starting with the feature's configured provider, if it has one
 */
function buildFallbackChain(featureProvider?: ProviderName): ProviderName[] {
  const config = getAIConfig();
  const [first] = config.fallbackChain;
  // Someone who picked a provider has not agreed to use another account or key when it fails
  if (usesOnlyChatGPT() || (getChosenProvider() && getProvider(first).isAvailable())) return [first];
  const chain: ProviderName[] = featureProvider ? [featureProvider] : [];

  // Add other providers from fallback chain that aren't already included
  for (const name of config.fallbackChain) {
    if (!chain.includes(name)) {
      chain.push(name);
    }
  }

  return chain;
}

/** gpt-oss likes special hyphens and spaces that many terminal fonts lack */
function cleanText(text: string): string {
  return stripControlCodes(text).replace(/[\u2010\u2011]/g, '-').replace(/[\u00A0\u202F]/g, ' ');
}

function unavailableError(): AIProviderError {
  return usesOnlyChatGPT() ? signInAgainError() : noProviderError();
}

/**
 * Complete a request using the configured provider with fallback support
 */
export async function complete(
  request: AICompletionRequest,
  feature: FeatureType = 'chat'
): Promise<AICompletionResponse> {
  const config = getAIConfig();
  const featureConfig = config.features[feature];
  const chain = buildFallbackChain(featureConfig.provider);

  // The first failure is from the provider the user expects to be using
  let firstError: AIProviderError | null = null;

  for (const providerName of chain) {
    const provider = getProvider(providerName);

    if (!provider.isAvailable()) {
      continue;
    }

    try {
      // Build request with feature config defaults
      const fullRequest: AICompletionRequest = {
        ...request,
        model: request.model ?? (providerName === featureConfig.provider ? featureConfig.model : undefined),
        maxTokens: request.maxTokens ?? featureConfig.maxTokens ?? config.defaultMaxTokens,
        temperature: request.temperature ?? featureConfig.temperature ?? config.defaultTemperature,
      };

      // Execute with retry
      const response = await withRetry(() => {
        request.signal?.throwIfAborted();
        return provider.complete(fullRequest);
      }, DEFAULT_RETRY_CONFIG, undefined, request.signal);
      if (!response.content && response.toolCalls.length === 0) {
        throw new Error('the model returned an empty response');
      }
      return { ...response, content: response.content && cleanText(response.content) };
    } catch (error) {
      // A cancelled request is not a failure, so no other provider may get it
      request.signal?.throwIfAborted();
      firstError ??= describeProviderError(providerName, error);
      // Someone using their plan has not agreed to pay for an API key instead
      if (providerName === 'chatgpt') break;
      // Continue to next provider in chain
    }
  }

  throw firstError ?? unavailableError();
}

/**
 * Stream a response using the configured provider
 * Note: Streaming does not support fallback mid-stream
 */
export async function* stream(
  request: AICompletionRequest,
  feature: FeatureType = 'chat'
): AsyncIterable<AIStreamChunk> {
  const config = getAIConfig();
  const featureConfig = config.features[feature];

  // Find first available provider that supports streaming
  const chain = buildFallbackChain(featureConfig.provider);
  let firstError: AIProviderError | null = null;

  for (const providerName of chain) {
    const provider = getProvider(providerName);

    if (!provider.isAvailable() || !provider.supportsStreaming) {
      continue;
    }

    try {
      const fullRequest: AICompletionRequest = {
        ...request,
        model: request.model ?? (providerName === featureConfig.provider ? featureConfig.model : undefined),
        maxTokens: request.maxTokens ?? featureConfig.maxTokens ?? config.defaultMaxTokens,
        temperature: request.temperature ?? featureConfig.temperature ?? config.defaultTemperature,
      };

      for await (const chunk of provider.stream(fullRequest)) {
        request.signal?.throwIfAborted();
        yield { ...chunk, content: chunk.content && cleanText(chunk.content) };
      }
      return;
    } catch (error) {
      request.signal?.throwIfAborted();
      firstError ??= describeProviderError(providerName, error);
      // Someone using their plan has not agreed to pay for an API key instead
      if (providerName === 'chatgpt') break;
    }
  }

  throw firstError ?? unavailableError();
}

/**
 * Check if any AI provider is available
 */
export function isAIAvailable(): boolean {
  return buildFallbackChain().some((name) => getProvider(name).isAvailable());
}

/**
 * Get the name of the first available provider
 */
export function getActiveProvider(): ProviderName | null {
  for (const name of buildFallbackChain()) {
    if (getProvider(name).isAvailable()) {
      return name;
    }
  }
  return null;
}

/**
 * Describe the model that will answer, e.g. "OpenAI gpt-6-luna"
 */
export function getActiveModelLabel(): string | null {
  const name = getActiveProvider();
  if (!name && usesOnlyChatGPT()) return 'ChatGPT signed out (type setup)';
  if (!name) return null;
  if (name === 'chatgpt') return `Using ChatGPT plan (${getProvider(name).defaultModel})`;
  // Groq model ids carry their maker ("openai/gpt-oss-120b"), which reads like a provider
  const model = getProvider(name).defaultModel.split('/').pop();
  return `${PROVIDER_LABELS[name]} ${model}`;
}

/**
 * Get cost estimate for a completion
 */
export function estimateCost(
  promptTokens: number,
  completionTokens: number,
  feature: FeatureType = 'chat'
): number {
  const config = getAIConfig();
  const featureConfig = config.features[feature];
  const providerName = featureConfig.provider ?? getActiveProvider();
  if (!providerName) return 0;
  return getProvider(providerName).estimateCost(promptTokens, completionTokens, featureConfig.model);
}
