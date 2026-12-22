/**
 * AI Agent - Chat and tool orchestration
 * Uses the multi-provider AI client for all completions
 * Integrates conversational memory and user preferences
 */

import { complete } from './client.js';
import { describeActivity } from './activity.js';
import { tools, type ToolName } from './tools.js';
import { executeTool } from './executor.js';
import { buildContextualPrompt, buildFinancialContext } from './prompts.js';
import {
  getOrCreateSession,
  addMessage,
  getSessionMessages,
  trackSymbol,
  extractSymbolsFromText,
  type ChatSession,
} from '../db/memory.js';
import { learnFromText, type LearnedPreference } from '../db/preferences.js';
import type { ToolResult } from '../types/index.js';
import type { AICompletionResponse, AIMessage, AITool, AIToolCall } from './providers/types.js';

/** Enough for a question that builds on earlier lookups; after that the AI has to answer */
const MAX_TOOL_ROUNDS = 4;

/** Five questions with their answers; free AI plans allow few tokens per minute */
const HISTORY_MESSAGES = 10;

export interface AgentResponse {
  message: string;
  toolResults: ToolResult[];
  /** What was really looked up */
  activity: string;
  sessionId?: number;
  learnedPreferences: LearnedPreference[];
}

// Current active session (managed per process)
let activeSession: ChatSession | null = null;

/**
 * Get or create the active chat session
 */
export function getActiveSession(): ChatSession {
  if (!activeSession) {
    activeSession = getOrCreateSession();
  }
  return activeSession;
}

/**
 * Start a new chat session
 */
export function startNewSession(): ChatSession {
  activeSession = getOrCreateSession();
  return activeSession;
}

/**
 * Convert tools to AI provider format
 */
const aiTools: AITool[] = tools.map((t) => ({
  type: 'function' as const,
  function: {
    name: t.function.name,
    description: t.function.description,
    parameters: t.function.parameters,
  },
}));

/**
 * Build messages array for AI request: who DevFolio is, the recent conversation, then the question
 */
function buildMessages(userMessage: string, sessionId: number): AIMessage[] {
  const history = getSessionMessages(sessionId, HISTORY_MESSAGES)
    .filter((m) => m.content)
    .map((m) => ({ role: m.role, content: m.content }));

  // Add financial context to user message for richer understanding
  const context = buildFinancialContext();
  const enrichedUserMessage = context
    ? `${userMessage}\n\n[CONTEXT]\n${context}`
    : userMessage;

  return [
    { role: 'system', content: buildContextualPrompt() },
    ...history,
    { role: 'user', content: enrichedUserMessage },
  ];
}

/**
 * Process and store conversation data
 * Returns learned preferences for transparency
 */
function processConversation(
  sessionId: number,
  userMessage: string,
  assistantMessage: string,
  toolCalls: unknown[],
  toolResults: unknown[]
): LearnedPreference[] {
  // Store messages
  addMessage(sessionId, 'user', userMessage);
  addMessage(sessionId, 'assistant', assistantMessage, toolCalls, toolResults);

  // Track mentioned symbols
  const userSymbols = extractSymbolsFromText(userMessage);
  const assistantSymbols = extractSymbolsFromText(assistantMessage);
  const allSymbols = [...new Set([...userSymbols, ...assistantSymbols])];

  for (const symbol of allSymbols) {
    trackSymbol(sessionId, symbol, userMessage.substring(0, 100));
  }

  // Learn preferences from user message and return what was learned
  return learnFromText(userMessage);
}

export interface ChatOptions {
  /** Once aborted, no further tool runs and nothing about the question is kept */
  signal?: AbortSignal;
  /** Told about each change as soon as it is saved, because the answer may still fail or be cancelled */
  onChange?: (change: string) => void;
}

/**
 * Answer a question with tool support and memory
 */
export async function chat(userMessage: string, { signal, onChange }: ChatOptions = {}): Promise<AgentResponse> {
  const session = getActiveSession();
  const messages = buildMessages(userMessage, session.id);
  const toolResults: ToolResult[] = [];

  const allToolCalls: AIToolCall[] = [];
  const ask = (toolChoice: 'auto' | 'none'): Promise<AICompletionResponse> =>
    complete({ messages, tools: aiTools, toolChoice, maxTokens: 1024, signal }, 'chat');

  let response = await ask('auto');

  for (let round = 1; response.toolCalls.length > 0; round++) {
    allToolCalls.push(...response.toolCalls);
    messages.push({ role: 'assistant', content: response.content ?? '', toolCalls: response.toolCalls });

    for (const toolCall of response.toolCalls) {
      // Tools can change the watchlist and portfolio
      signal?.throwIfAborted();
      const result = await executeTool(toolCall.name as ToolName, toolCall.arguments, signal);
      if (result.changed) onChange?.(result.changed);
      toolResults.push(result);
      messages.push({ role: 'tool', toolCallId: toolCall.id, content: JSON.stringify(result.result) });
    }

    if (round === MAX_TOOL_ROUNDS) {
      response = await ask('none');
      break;
    }
    response = await ask('auto');
  }

  signal?.throwIfAborted();
  const message = response.content ?? '';
  const learnedPreferences = processConversation(session.id, userMessage, message, allToolCalls, toolResults);

  return { message, toolResults, activity: describeActivity(allToolCalls, toolResults), sessionId: session.id, learnedPreferences };
}

/**
 * Chat for the legacy CLI, which prints the answer through a callback
 */
export async function streamChat(
  userMessage: string,
  onToken: (token: string) => void
): Promise<AgentResponse> {
  const response = await chat(userMessage);
  onToken(response.message);
  return response;
}
