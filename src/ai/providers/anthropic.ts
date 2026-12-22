/**
 * Anthropic Provider Implementation
 * Uses the Messages API
 */

import Anthropic from '@anthropic-ai/sdk';
import type {
  AIMessage,
  AIProvider,
  AICompletionRequest,
  AICompletionResponse,
  AIStreamChunk,
  AIToolCall,
  AIProviderConfig,
} from './types.js';

// Cost per 1M tokens (USD)
const ANTHROPIC_PRICING: Record<string, { input: number; output: number }> = {
  'claude-sonnet-5-6': { input: 2.00, output: 10.00 },
};

// The model thinks before it answers, so leave room for that on top of the answer
const THINKING_TOKENS = 2048;

// @anthropic-ai/sdk 0.71 sends this but only types it on the beta endpoint
const LOW_EFFORT: object = { output_config: { effort: 'low' } };

function toAnthropicMessages(messages: AIMessage[]): {
  system: string | undefined;
  messages: Anthropic.MessageParam[];
} {
  return {
    system: messages.find((m) => m.role === 'system')?.content,
    messages: messages.filter((m) => m.role !== 'system').map(toAnthropicMessage),
  };
}

function toAnthropicMessage(m: AIMessage): Anthropic.MessageParam {
  if (m.role === 'tool') {
    return {
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: m.toolCallId ?? '', content: m.content }],
    };
  }
  if (m.role === 'assistant' && m.toolCalls?.length) {
    const text: Anthropic.TextBlockParam[] = m.content ? [{ type: 'text', text: m.content }] : [];
    return {
      role: 'assistant',
      content: [
        ...text,
        ...m.toolCalls.map((tc) => ({
          type: 'tool_use' as const,
          id: tc.id,
          name: tc.name,
          input: tc.arguments,
        })),
      ],
    };
  }
  return { role: m.role as 'user' | 'assistant', content: m.content };
}

export class AnthropicProvider implements AIProvider {
  readonly name = 'anthropic';
  readonly defaultModel = 'claude-sonnet-5-6';
  readonly supportsTools = true;
  readonly supportsStreaming = true;

  private client: Anthropic | null = null;
  private apiKey: string | undefined;

  constructor(config?: AIProviderConfig) {
    this.apiKey = config?.apiKey ?? process.env.ANTHROPIC_API_KEY;
  }

  isAvailable(): boolean {
    return !!this.apiKey;
  }

  private getClient(): Anthropic {
    if (!this.client) {
      if (!this.apiKey) {
        throw new Error('Anthropic API key not configured');
      }
      this.client = new Anthropic({ apiKey: this.apiKey, maxRetries: 0 });
    }
    return this.client;
  }

  async complete(request: AICompletionRequest): Promise<AICompletionResponse> {
    const client = this.getClient();
    const model = request.model ?? this.defaultModel;

    const { system, messages } = toAnthropicMessages(request.messages);

    const tools: Anthropic.Tool[] | undefined = request.tools?.map((t) => ({
      name: t.function.name,
      description: t.function.description,
      input_schema: t.function.parameters as Anthropic.Tool.InputSchema,
    }));

    const response = await client.messages.create({
      model,
      max_tokens: (request.maxTokens ?? 1024) + THINKING_TOKENS,
      ...LOW_EFFORT,
      system,
      messages,
      tools,
      tool_choice: tools && request.toolChoice === 'none' ? { type: 'none' } : undefined,
    }, { signal: request.signal });

    // Extract content and tool calls
    let content: string | null = null;
    const toolCalls: AIToolCall[] = [];

    for (const block of response.content) {
      if (block.type === 'text') {
        content = block.text;
      } else if (block.type === 'tool_use') {
        toolCalls.push({
          id: block.id,
          name: block.name,
          arguments: block.input as Record<string, unknown>,
        });
      }
    }

    return {
      content,
      toolCalls,
      usage: {
        promptTokens: response.usage.input_tokens,
        completionTokens: response.usage.output_tokens,
        totalTokens: response.usage.input_tokens + response.usage.output_tokens,
      },
      model,
      provider: this.name,
    };
  }

  async *stream(request: AICompletionRequest): AsyncIterable<AIStreamChunk> {
    const client = this.getClient();
    const model = request.model ?? this.defaultModel;

    const { system, messages } = toAnthropicMessages(request.messages);

    const stream = client.messages.stream({
      model,
      max_tokens: (request.maxTokens ?? 1024) + THINKING_TOKENS,
      ...LOW_EFFORT,
      system,
      messages,
    }, { signal: request.signal });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield { content: event.delta.text, done: false };
      }
    }

    yield { done: true };
  }

  estimateCost(promptTokens: number, completionTokens: number, model?: string): number {
    const pricing =
      ANTHROPIC_PRICING[model ?? this.defaultModel] ?? ANTHROPIC_PRICING[this.defaultModel];
    return (
      (promptTokens / 1_000_000) * pricing.input +
      (completionTokens / 1_000_000) * pricing.output
    );
  }
}
