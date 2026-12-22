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
import { GroqProvider } from './providers/groq.js';
import { OpenAIProvider } from './providers/openai.js';
import { AnthropicProvider } from './providers/anthropic.js';
import { OllamaProvider } from './providers/ollama.js';
import { PROVIDER_LABELS } from './providers/types.js';
import { getAIConfig, resetAIConfig } from './config.js';
import { AIProviderError, describeProviderError, noProviderError } from './errors.js';
import { withRetry, DEFAULT_RETRY_CONFIG } from './retry.js';

// Singleton providers - lazy initialized
const providers: Map<ProviderName, AIProvider> = new Map();

/**
 * Create a provider, reading credentials from the environment unless given
 */
export function createProvider(name: ProviderName, config?: AIProviderConfig): AIProvider {
  switch (name) {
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
  const chain: ProviderName[] = featureProvider ? [featureProvider] : [];

  // Add other providers from fallback chain that aren't already included
  for (const name of config.fallbackChain) {
    if (!chain.includes(name)) {
      chain.push(name);
    }
  }

  return chain;
}

export interface AIClientOptions {
  /** Override the feature type to use different model config */
  feature?: FeatureType;
  /** Skip fallback chain, only use specified provider */
  noFallback?: boolean;
}

/**
 * Complete a request using the configured provider with fallback support
 */
export async function complete(
  request: AICompletionRequest,
  feature: FeatureType = 'chat',
  options: AIClientOptions = {}
): Promise<AICompletionResponse> {
  const config = getAIConfig();
  const featureConfig = config.features[options.feature ?? feature];
  const chain = options.noFallback && featureConfig.provider
    ? [featureConfig.provider]
    : buildFallbackChain(featureConfig.provider);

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
      const response = await withRetry(() => provider.complete(fullRequest), DEFAULT_RETRY_CONFIG);
      if (!response.content && response.toolCalls.length === 0) {
        throw new Error('the model returned an empty response');
      }
      return response;
    } catch (error) {
      firstError ??= describeProviderError(providerName, error);
      // Continue to next provider in chain
    }
  }

  throw firstError ?? noProviderError();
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

      yield* provider.stream(fullRequest);
      return;
    } catch (error) {
      firstError ??= describeProviderError(providerName, error);
    }
  }

  throw firstError ?? noProviderError();
}

/**
 * Check if any AI provider is available
 */
export function isAIAvailable(): boolean {
  const config = getAIConfig();
  return config.fallbackChain.some((name) => getProvider(name).isAvailable());
}

/**
 * Get the name of the first available provider
 */
export function getActiveProvider(): ProviderName | null {
  const config = getAIConfig();
  for (const name of config.fallbackChain) {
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
  if (!name) return null;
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
