/**
 * Answering on the user's ChatGPT plan, against a local fake of OpenAI's servers
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeCredentials } from '../chatgpt/credentials.js';
import { startFakeOpenAI, type FakeOpenAI } from '../chatgpt/fakeOpenAI.js';
import { complete, getActiveModelLabel, resetAIClient, stream } from '../client.js';
import type { AIMessage, AITool } from './types.js';

const RESPONSES_PATH = '/v1/responses';
const completed = { type: 'response.completed', response: { usage: { input_tokens: 5, output_tokens: 2, total_tokens: 7 } } };
const answer = [
  { type: 'response.output_text.delta', delta: 'A ' },
  { type: 'response.output_text.delta', delta: 'share.' },
  completed,
];
const messages: AIMessage[] = [
  { role: 'system', content: 'Be brief.' },
  { role: 'user', content: 'What is a stock?' },
];
const tools: AITool[] = [
  { type: 'function', function: { name: 'show_portfolio', description: 'Show it', parameters: { type: 'object', properties: {} } } },
];

let openai: FakeOpenAI;

beforeEach(async () => {
  openai = await startFakeOpenAI();
  for (const name of ['GROQ_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'OLLAMA_URL']) vi.stubEnv(name, undefined);
  vi.stubEnv('DEVFOLIO_PROVIDER', 'chatgpt');
  writeCredentials({
    hostId: 'urn:uuid:1',
    clientId: 'oaiapp_1',
    session: { accessToken: 'access_0', refreshToken: 'refresh_0', expiresAt: Date.now() + 3_600_000 },
  });
  resetAIClient();
});

afterEach(() => openai.close());

function reply(events: object[]): void {
  openai.replies[RESPONSES_PATH] = { status: 200, events };
}

describe('ChatGPT plan', () => {
  it('answers with the sign-in and only the options plans accept', async () => {
    reply(answer);
    const response = await complete({ messages, maxTokens: 10, temperature: 0.5 });

    expect(response).toMatchObject({ content: 'A share.', toolCalls: [], usage: { totalTokens: 7 } });
    expect(getActiveModelLabel()).toBe('Using ChatGPT plan (gpt-6-luna)');
    const [request] = openai.requestsTo(RESPONSES_PATH);
    expect(request.authorization).toBe('Bearer access_0');
    expect(request.json).toEqual({
      model: 'gpt-6-luna',
      instructions: 'Be brief.',
      input: [{ role: 'user', content: 'What is a stock?' }],
      reasoning: { effort: 'none' },
      store: false,
      stream: true,
    });
  });

  it('streams', async () => {
    reply(answer);
    const parts: (string | undefined)[] = [];
    for await (const chunk of stream({ messages })) parts.push(chunk.content);
    expect(parts).toEqual(['A ', 'share.', undefined]);
  });

  it('calls tools and sends their results back', async () => {
    reply([
      { type: 'response.output_item.done', item: { type: 'function_call', namespace: 'devfolio', call_id: 'call_1', name: 'show_portfolio', arguments: '{}' } },
      completed,
    ]);
    const { toolCalls } = await complete({ messages, tools });
    expect(toolCalls).toEqual([{ id: 'call_1', name: 'show_portfolio', arguments: {} }]);

    reply(answer);
    await complete({
      messages: [...messages, { role: 'assistant', content: '', toolCalls }, { role: 'tool', toolCallId: 'call_1', content: '[]' }],
      tools,
      toolChoice: 'none',
    });

    const [first, second] = openai.requestsTo(RESPONSES_PATH).map((request) => request.json);
    expect(first.tools).toMatchObject([{ type: 'namespace', name: 'devfolio', tools: [{ type: 'function', name: 'show_portfolio' }] }]);
    expect(second.tool_choice).toBe('none');
    expect(second.input.slice(1)).toEqual([
      { type: 'function_call', namespace: 'devfolio', call_id: 'call_1', name: 'show_portfolio', arguments: '{}' },
      { type: 'function_call_output', call_id: 'call_1', output: '[]' },
    ]);
  });

  it('never sends the sign-in to a server set up for API keys', async () => {
    vi.stubEnv('OPENAI_BASE_URL', 'https://proxy.example/custom');
    reply(answer);
    await complete({ messages });
    expect(openai.requestsTo(RESPONSES_PATH)).toHaveLength(1);
  });
});

describe('ChatGPT plan problems', () => {
  const limit = { code: 'subscription_sharing_usage_limit_exceeded', message: 'limit' };

  it.each([
    ['an ineligible plan', 403, { error: { code: 'subscription_sharing_user_not_eligible', message: 'no' } }, "plan can't be used in other apps"],
    ['a usage limit', 429, { error: limit }, 'https://chatgpt.com/settings/usage'],
    ['a disconnected app', 401, { detail: 'Unauthorized' }, 'Type "setup" to sign in again'],
    ['a blocked region', 403, { detail: 'Forbidden' }, 'account or region'],
  ])('explains %s without retrying', async (_, status, body, message) => {
    openai.replies[RESPONSES_PATH] = { status, body };
    await expect(complete({ messages })).rejects.toThrow(message);
    expect(openai.requestsTo(RESPONSES_PATH)).toHaveLength(1);
  });

  it('explains a usage limit reached during an answer', async () => {
    reply([{ type: 'response.failed', response: { error: limit } }]);
    await expect(complete({ messages })).rejects.toThrow('usage limit');
  });

  it('does not pass off a cut-off answer as complete', async () => {
    reply(answer.slice(0, 1));
    await expect(complete({ messages })).rejects.toThrow('cut off');
  });

  it('does not move on to an API key the user would pay for', async () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-x');
    resetAIClient();
    openai.replies[RESPONSES_PATH] = { status: 429, body: { error: limit } };
    await expect(complete({ messages })).rejects.toThrow('usage limit');
    expect(openai.requestsTo('/v1/chat/completions')).toHaveLength(0);
  });
});
