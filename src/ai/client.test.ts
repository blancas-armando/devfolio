/**
 * Bring-your-own-key tests: any one provider's key must be enough
 */

import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { complete, getActiveModelLabel, isAIAvailable, resetAIClient } from './client.js';
import type { AIMessage } from './providers/types.js';

const question = { messages: [{ role: 'user' as const, content: 'What is a stock?' }] };

const chatReply = { choices: [{ message: { content: 'A share.' } }] };
const claudeReply = { content: [{ type: 'text', text: 'A share.' }], usage: {} };

// Every provider talks to this server, so no test can reach a real API
let nextReply: { status: number; body: object; headers?: Record<string, string> };
let sentBody: Record<string, any>;
let baseUrl: string;
let onRequest = (): void => {};

const server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  sentBody = JSON.parse(Buffer.concat(chunks).toString());
  onRequest();
  res.writeHead(nextReply.status, { 'content-type': 'application/json', ...nextReply.headers });
  res.end(JSON.stringify(nextReply.body));
});

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

function reply(status: number, body: object, headers?: Record<string, string>): void {
  nextReply = { status, body, headers };
}

beforeEach(() => {
  for (const name of ['GROQ_API_KEY', 'OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'OLLAMA_URL', 'DEVFOLIO_PROVIDER']) {
    vi.stubEnv(name, undefined);
  }
  for (const name of ['GROQ_BASE_URL', 'OPENAI_BASE_URL', 'ANTHROPIC_BASE_URL']) {
    vi.stubEnv(name, baseUrl);
  }
  resetAIClient();
});

afterEach(() => {
  onRequest = () => {};
  vi.unstubAllEnvs();
});

describe('bring your own key', () => {
  it.each([
    ['GROQ_API_KEY', 'openai/gpt-oss-120b', 'Groq gpt-oss-120b', chatReply],
    ['OPENAI_API_KEY', 'gpt-6-luna', 'OpenAI gpt-6-luna', chatReply],
    ['ANTHROPIC_API_KEY', 'claude-sonnet-5-6', 'Anthropic claude-sonnet-5-6', claudeReply],
    ['OLLAMA_URL', 'llama3.2', 'Ollama llama3.2', { message: { content: 'A share.' } }],
  ])('%s alone answers with that provider\'s own model', async (name, model, label, body) => {
    // Doubles as the key, or as the address for Ollama
    vi.stubEnv(name, baseUrl);
    reply(200, body);

    expect(getActiveModelLabel()).toBe(label);
    expect((await complete(question)).content).toBe('A share.');
    expect(sentBody.model).toBe(model);
  });

  it('uses the provider chosen in setup when several keys exist', () => {
    vi.stubEnv('GROQ_API_KEY', 'gsk_x');
    vi.stubEnv('OPENAI_API_KEY', 'sk-x');
    expect(getActiveModelLabel()).toContain('Groq');

    vi.stubEnv('DEVFOLIO_PROVIDER', 'openai');
    resetAIClient();
    expect(getActiveModelLabel()).toContain('OpenAI');
  });

  it('says so when nothing is configured', async () => {
    expect(isAIAvailable()).toBe(false);
    expect(getActiveModelLabel()).toBeNull();
    await expect(complete(question)).rejects.toThrow('AI features need a paid ChatGPT plan or an API key');
  });

  it.each([
    [401, { error: { message: 'Incorrect API key provided: sk-abc' } }, 'OpenAI rejected this API key'],
    [404, { error: { message: 'model gone' } }, 'OpenAI request failed: 404 model gone'],
  ])('explains a %i from the provider', async (status, body, message) => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-x');
    reply(status, body);
    await expect(complete(question)).rejects.toThrow(message);
  });
});

it('shows only the message from a Groq error, and asks again when a tool request was garbled', async () => {
  vi.stubEnv('GROQ_API_KEY', 'gsk_x');
  const requests = vi.fn();
  onRequest = requests;
  reply(400, { error: { message: 'Failed to call a function', code: 'tool_use_failed' } });

  await expect(complete(question)).rejects.toThrow(/^Groq request failed: Failed to call a function$/);
  expect(requests).toHaveBeenCalledTimes(3);
});

describe('a used-up limit', () => {
  const limited = { error: { message: 'Rate limit reached for model' } };
  const requests = vi.fn();

  beforeEach(() => {
    requests.mockReset();
    onRequest = requests;
    vi.stubEnv('GROQ_API_KEY', 'gsk_x');
    vi.stubEnv('OPENAI_API_KEY', 'sk-x');
    vi.stubEnv('DEVFOLIO_PROVIDER', 'groq');
  });

  it('says how long a long wait is, without asking again or using another key', async () => {
    reply(429, limited, { 'retry-after': '42' });

    await expect(complete(question)).rejects.toThrow('Groq limit reached. Try again in 42 seconds.');
    expect(requests).toHaveBeenCalledTimes(1);
  });

  it('waits out a short one', async () => {
    reply(429, limited, { 'retry-after': '0.2' });
    requests.mockImplementationOnce(() => {}).mockImplementation(() => reply(200, chatReply));

    expect((await complete(question)).content).toBe('A share.');
    expect(requests).toHaveBeenCalledTimes(2);
  });

  it('stops waiting when cancelled', async () => {
    reply(429, limited, { 'retry-after': '14' });

    await expect(complete({ ...question, signal: AbortSignal.timeout(100) })).rejects.toMatchObject({ name: 'TimeoutError' });
    expect(requests).toHaveBeenCalledTimes(1);
  });
});

describe('cancelling a request', () => {
  it('does not hand the question to the next provider', async () => {
    vi.stubEnv('GROQ_API_KEY', 'gsk_x');
    vi.stubEnv('OPENAI_API_KEY', 'sk-x');
    reply(200, chatReply);
    const controller = new AbortController();
    const requests = vi.fn(() => controller.abort());
    onRequest = requests;

    await expect(complete({ ...question, signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(requests).toHaveBeenCalledTimes(1);
  });
});

describe('tool results', () => {
  const messages: AIMessage[] = [
    { role: 'user', content: 'Show my portfolio' },
    { role: 'assistant', content: '', toolCalls: [{ id: 'call_1', name: 'show_portfolio', arguments: {} }] },
    { role: 'tool', toolCallId: 'call_1', content: '[]' },
  ];

  it.each(['GROQ_API_KEY', 'OPENAI_API_KEY'])('follow the call they answer (%s)', async (name) => {
    vi.stubEnv(name, 'key');
    reply(200, chatReply);
    await complete({ messages });

    const [, assistant, tool] = sentBody.messages;
    expect(assistant.tool_calls[0]).toMatchObject({ id: 'call_1', function: { name: 'show_portfolio', arguments: '{}' } });
    expect(tool.tool_call_id).toBe('call_1');
  });

  it('follow the call they answer (ANTHROPIC_API_KEY)', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'key');
    reply(200, claudeReply);
    await complete({ messages });

    const [, assistant, tool] = sentBody.messages;
    expect(assistant.content).toEqual([{ type: 'tool_use', id: 'call_1', name: 'show_portfolio', input: {} }]);
    expect(tool.content[0]).toMatchObject({ type: 'tool_result', tool_use_id: 'call_1' });
  });
});
