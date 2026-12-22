/**
 * Message conversion for the Chat Completions format shared by OpenAI and Groq
 */

import type OpenAI from 'openai';
import type { AIMessage } from './types.js';

export type ChatCompletionMessage =
  | OpenAI.Chat.ChatCompletionSystemMessageParam & { content: string }
  | OpenAI.Chat.ChatCompletionUserMessageParam & { content: string }
  | { role: 'assistant'; content: string; tool_calls?: OpenAI.Chat.ChatCompletionMessageFunctionToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export function toChatCompletionMessages(messages: AIMessage[]): ChatCompletionMessage[] {
  return messages.map((m) => {
    if (m.role === 'tool') {
      return { role: 'tool', tool_call_id: m.toolCallId ?? '', content: m.content };
    }
    if (m.role === 'assistant' && m.toolCalls?.length) {
      return {
        role: 'assistant',
        content: m.content,
        tool_calls: m.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: { name: tc.name, arguments: JSON.stringify(tc.arguments) },
        })),
      };
    }
    return { role: m.role, content: m.content };
  });
}
