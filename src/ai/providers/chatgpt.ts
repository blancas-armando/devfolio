/**
 * ChatGPT Provider Implementation
 * Uses the Responses API with the user's ChatGPT plan instead of an API key
 * https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations
 */

import OpenAI from 'openai';
import type {
  NamespaceTool,
  ResponseInput,
  ResponseStreamEvent,
  ResponseUsage,
} from 'openai/resources/responses/responses';
import { API_URL, forgetRejectedSession, getAccessToken, isSignedIn } from '../chatgpt/credentials.js';
import { explainChatGPTError } from '../errors.js';
import type {
  AIMessage,
  AIProvider,
  AICompletionRequest,
  AICompletionResponse,
  AIStreamChunk,
  AITool,
  AIToolCall,
} from './types.js';

/** ChatGPT plans only accept function tools inside a namespace */
const NAMESPACE = 'devfolio';

export class ChatGPTProvider implements AIProvider {
  readonly name = 'chatgpt';
  readonly defaultModel = 'gpt-6-luna';
  readonly supportsTools = true;
  readonly supportsStreaming = true;

  isAvailable(): boolean {
    return isSignedIn();
  }

  async complete(request: AICompletionRequest): Promise<AICompletionResponse> {
    let content = '';
    let usage: ResponseUsage | undefined;
    const toolCalls: AIToolCall[] = [];

    for await (const event of this.respond(request)) {
      if (event.type === 'response.output_text.delta') {
        content += event.delta;
      } else if (event.type === 'response.output_item.done' && event.item.type === 'function_call') {
        toolCalls.push({
          id: event.item.call_id,
          name: event.item.name,
          arguments: JSON.parse(event.item.arguments),
        });
      } else if (event.type === 'response.completed') {
        usage = event.response.usage;
      }
    }

    return {
      content,
      toolCalls,
      usage: {
        promptTokens: usage?.input_tokens ?? 0,
        completionTokens: usage?.output_tokens ?? 0,
        totalTokens: usage?.total_tokens ?? 0,
      },
      model: request.model ?? this.defaultModel,
      provider: this.name,
    };
  }

  async *stream(request: AICompletionRequest): AsyncIterable<AIStreamChunk> {
    for await (const event of this.respond(request)) {
      if (event.type === 'response.output_text.delta') {
        yield { content: event.delta, done: false };
      }
    }
    yield { done: true };
  }

  estimateCost(): number {
    // Included in the user's plan
    return 0;
  }

  /**
   * Run a request to the end. Plans don't accept maxTokens or temperature
   */
  private async *respond(request: AICompletionRequest): AsyncIterable<ResponseStreamEvent> {
    let accessToken = '';
    try {
      accessToken = await getAccessToken();
      // The token may only go to OpenAI, so ignore any OPENAI_* overrides meant for API keys
      const client = new OpenAI({
        apiKey: accessToken,
        baseURL: API_URL,
        organization: null,
        project: null,
        maxRetries: 0,
      });
      const events = await client.responses.create({
        model: request.model ?? this.defaultModel,
        instructions: toInstructions(request.messages),
        input: toInput(request.messages),
        reasoning: { effort: 'none' },
        ...(request.tools && {
          tools: [toNamespace(request.tools)],
          tool_choice: request.toolChoice ?? 'auto',
        }),
        store: false,
        stream: true,
      }, { signal: request.signal });

      for await (const event of events) {
        if (event.type === 'response.failed') {
          const { code, message } = event.response.error ?? {};
          throw Object.assign(new Error(message ?? 'the response failed'), { code });
        }
        yield event;
        if (event.type === 'response.completed') return;
      }
      throw new Error('the response was cut off');
    } catch (error) {
      if (error instanceof OpenAI.AuthenticationError) {
        // The rejection is what the user needs to hear about, even if the file can't be changed
        await forgetRejectedSession(accessToken).catch(() => {});
      }
      throw explainChatGPTError(error);
    }
  }
}

function toInstructions(messages: AIMessage[]): string {
  return messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
}

function toInput(messages: AIMessage[]): ResponseInput {
  return messages.flatMap((m): ResponseInput => {
    if (m.role === 'system') return [];
    if (m.role === 'tool') {
      return [{ type: 'function_call_output', call_id: m.toolCallId ?? '', output: m.content }];
    }
    return [
      ...(m.content ? [{ role: m.role, content: m.content }] : []),
      ...(m.toolCalls ?? []).map((call) => ({
        type: 'function_call' as const,
        namespace: NAMESPACE,
        call_id: call.id,
        name: call.name,
        arguments: JSON.stringify(call.arguments),
      })),
    ];
  });
}

function toNamespace(tools: AITool[]): NamespaceTool {
  return {
    type: 'namespace',
    name: NAMESPACE,
    description: 'Market data and the user\'s watchlist and portfolio in DevFolio.',
    tools: tools.map((tool) => ({ type: 'function', ...tool.function, strict: false })),
  };
}
