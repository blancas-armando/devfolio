/**
 * Groq Provider Implementation
 * Uses Groq's fast inference API with open-weight models
 */

import Groq from 'groq-sdk';
import type {
  AIProvider,
  AICompletionRequest,
  AICompletionResponse,
  AIStreamChunk,
  AIToolCall,
  AIProviderConfig,
} from './types.js';
import { toChatCompletionMessages } from './messages.js';

// Cost per 1M tokens (USD)
const GROQ_PRICING: Record<string, { input: number; output: number }> = {
  'openai/gpt-oss-120b': { input: 0.33, output: 0.71 },
  'mixtral-8x7b-32768': { input: 0.24, output: 0.24 },
  'gemma2-9b-it': { input: 0.20, output: 0.20 },
};

// The model reasons before it answers, so leave room for that on top of the answer
const REASONING_TOKENS = 1024;

// groq-sdk 0.8 sends these but doesn't type them
function reasoningParams(maxTokens = 1024): object {
  return { reasoning_effort: 'low', max_completion_tokens: maxTokens + REASONING_TOKENS };
}

export class GroqProvider implements AIProvider {
  readonly name = 'groq';
  readonly defaultModel = 'openai/gpt-oss-120b';
  readonly supportsTools = true;
  readonly supportsStreaming = true;

  private client: Groq | null = null;
  private apiKey: string | undefined;

  constructor(config?: AIProviderConfig) {
    this.apiKey = config?.apiKey ?? process.env.GROQ_API_KEY;
  }

  isAvailable(): boolean {
    return !!this.apiKey;
  }

  private getClient(): Groq {
    if (!this.client) {
      if (!this.apiKey) {
        throw new Error('Groq API key not configured');
      }
      this.client = new Groq({ apiKey: this.apiKey, maxRetries: 0 });
    }
    return this.client;
  }

  async complete(request: AICompletionRequest): Promise<AICompletionResponse> {
    const client = this.getClient();
    const model = request.model ?? this.defaultModel;

    const messages = toChatCompletionMessages(request.messages);

    const response = await client.chat.completions.create({
      model,
      messages,
      temperature: request.temperature ?? 0.3,
      ...reasoningParams(request.maxTokens),
      tools: request.tools as Groq.Chat.ChatCompletionTool[] | undefined,
      tool_choice: request.tools ? (request.toolChoice ?? 'auto') : undefined,
    }, { signal: request.signal });

    const choice = response.choices[0];
    const toolCalls: AIToolCall[] = [];

    if (choice.message.tool_calls) {
      for (const tc of choice.message.tool_calls) {
        toolCalls.push({
          id: tc.id,
          name: tc.function.name,
          arguments: JSON.parse(tc.function.arguments),
        });
      }
    }

    return {
      content: choice.message.content,
      toolCalls,
      usage: {
        promptTokens: response.usage?.prompt_tokens ?? 0,
        completionTokens: response.usage?.completion_tokens ?? 0,
        totalTokens: response.usage?.total_tokens ?? 0,
      },
      model,
      provider: this.name,
    };
  }

  async *stream(request: AICompletionRequest): AsyncIterable<AIStreamChunk> {
    const client = this.getClient();
    const model = request.model ?? this.defaultModel;

    const messages = toChatCompletionMessages(request.messages);

    const stream = await client.chat.completions.create({
      model,
      messages,
      temperature: request.temperature ?? 0.3,
      ...reasoningParams(request.maxTokens),
      stream: true,
    }, { signal: request.signal });

    for await (const chunk of stream) {
      const content = chunk.choices[0]?.delta?.content;
      if (content) {
        yield { content, done: false };
      }
    }

    yield { done: true };
  }

  estimateCost(promptTokens: number, completionTokens: number, model?: string): number {
    const pricing = GROQ_PRICING[model ?? this.defaultModel] ?? GROQ_PRICING[this.defaultModel];
    return (
      (promptTokens / 1_000_000) * pricing.input +
      (completionTokens / 1_000_000) * pricing.output
    );
  }
}
