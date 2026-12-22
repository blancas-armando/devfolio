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
let nextReply: { status: number; body: object };
let sentBody: Record<string, any>;
let baseUrl: string;

const server = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  sentBody = JSON.parse(Buffer.concat(chunks).toString());
  res.writeHead(nextReply.status, { 'content-type': 'application/json' });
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

function reply(status: number, body: object): void {
  nextReply = { status, body };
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

afterEach(() => vi.unstubAllEnvs());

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
    await expect(complete(question)).rejects.toThrow('AI features need a key');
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
