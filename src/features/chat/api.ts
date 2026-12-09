import { CHAT_API_BASE_URL } from '@/constants/config';
import { ApiError, isRecord, request } from '@/lib/api-client';

export interface ChatConfig {
  chatbot_enabled: boolean;
  min_app_version: string;
  max_message_chars: number;
  rate_limit_per_hour: number;
  rate_limit_per_day: number;
}

export interface ChatMessage {
  id: string | number;
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
  client_message_id?: string;
}

export interface ChatSummary {
  id: string | number;
  title?: string;
  created_at?: string;
  updated_at?: string;
}

export interface ChatListPage {
  items: ChatSummary[];
  next_cursor: string | null;
}

export interface ChatHistoryPage {
  items: ChatMessage[];
  next_cursor: string | null;
}

export interface SendChatMessageResult {
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

export interface PendingChatMessage {
  content: string;
  clientMessageId: string;
}

export class ChatApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly requestId?: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'ChatApiError';
  }
}

async function requestChat<T>(
  path: string,
  token: string,
  appVersion: string,
  options: { method?: 'GET' | 'POST' | 'DELETE'; body?: unknown } = {},
): Promise<T> {
  if (!CHAT_API_BASE_URL) {
    throw new ChatApiError('Chat service URL is not configured. Set EXPO_PUBLIC_CHAT_API_URL.');
  }
  if (!__DEV__ && !CHAT_API_BASE_URL.startsWith('https://')) {
    throw new ChatApiError('The production chat service URL must use HTTPS.');
  }
  if (!token) {
    throw new ChatApiError('Your session is unavailable. Please sign in again.');
  }

  const controller = new AbortController();
  const timeoutMs = options.method === 'POST' && path.endsWith('/messages')
    ? 60_000
    : 15_000;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timeout = setTimeout(() => {
      controller.abort();
      reject(new ApiError(
        `The chat service did not respond within ${Math.round(timeoutMs / 1000)} seconds.`,
        undefined,
        'request_timeout',
      ));
    }, timeoutMs);
  });
  try {
    return await Promise.race([
      request<T>(path, {
        ...options,
        token,
        baseUrl: CHAT_API_BASE_URL,
        headers: { 'X-App-Version': appVersion },
        signal: controller.signal,
      }),
      timeoutPromise,
    ]);
  } catch (cause) {
    if (cause instanceof ApiError) {
      throw new ChatApiError(
        cause.message,
        cause.status,
        cause.code,
        cause.requestId,
        cause.retryAfterMs,
      );
    }
    throw cause;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function isChatConfig(value: unknown): value is ChatConfig {
  return isRecord(value)
    && typeof value.chatbot_enabled === 'boolean'
    && typeof value.min_app_version === 'string'
    && typeof value.max_message_chars === 'number'
    && Number.isInteger(value.max_message_chars)
    && value.max_message_chars > 0
    && typeof value.rate_limit_per_hour === 'number'
    && typeof value.rate_limit_per_day === 'number';
}

function isChatMessage(value: unknown): value is ChatMessage {
  return isRecord(value)
    && (typeof value.id === 'string' || typeof value.id === 'number')
    && (value.role === 'user' || value.role === 'assistant')
    && typeof value.content === 'string';
}

function isChatSummary(value: unknown): value is ChatSummary {
  return isRecord(value)
    && (typeof value.id === 'string' || typeof value.id === 'number')
    && String(value.id).trim().length > 0;
}

export async function getChatConfig(token: string, appVersion: string): Promise<ChatConfig> {
  const result: unknown = await requestChat('/v1/config', token, appVersion);
  if (!isChatConfig(result)) {
    throw new ChatApiError('The chat service returned an invalid configuration.');
  }
  return result;
}

export async function listChats(
  token: string,
  appVersion: string,
  limit = 1,
): Promise<ChatListPage> {
  const query = new URLSearchParams({ limit: String(limit) });
  const result: unknown = await requestChat(`/v1/chats?${query.toString()}`, token, appVersion);
  if (
    !isRecord(result)
    || !Array.isArray(result.items)
    || !result.items.every(isChatSummary)
    || !(
      result.next_cursor === undefined
      || result.next_cursor === null
      || typeof result.next_cursor === 'string'
    )
  ) {
    throw new ChatApiError('The chat service returned an invalid chat list.');
  }
  return {
    items: result.items,
    next_cursor: typeof result.next_cursor === 'string' ? result.next_cursor : null,
  };
}

export async function createChat(token: string, appVersion: string): Promise<string> {
  const result: unknown = await requestChat('/v1/chats', token, appVersion, {
    method: 'POST',
    body: {},
  });
  if (
    !isRecord(result)
    || (typeof result.id !== 'string' && typeof result.id !== 'number')
    || !String(result.id).trim()
  ) {
    throw new ChatApiError('The chat service did not return a conversation ID.');
  }
  return String(result.id).trim();
}

export async function getOrCreateChat(token: string, appVersion: string): Promise<string> {
  let page: ChatListPage;
  try {
    page = await listChats(token, appVersion, 1);
  } catch (cause) {
    if (!(cause instanceof ChatApiError) || (cause.status !== 404 && cause.code !== 'not_found')) throw cause;
    page = await listChats(token, appVersion, 1);
  }
  if (page.items.length) return String(page.items[0].id).trim();
  return createChat(token, appVersion);
}

export async function getChatMessages(
  token: string,
  appVersion: string,
  chatId: string,
  cursor?: string,
): Promise<ChatHistoryPage> {
  const query = new URLSearchParams({ limit: '20' });
  if (cursor !== undefined) query.set('cursor', cursor);
  const result: unknown = await requestChat(
    `/v1/chats/${encodeURIComponent(chatId)}/messages?${query.toString()}`,
    token,
    appVersion,
  );
  if (
    !isRecord(result)
    || !Array.isArray(result.items)
    || !result.items.every(isChatMessage)
    || !(result.next_cursor === null || typeof result.next_cursor === 'string')
  ) {
    throw new ChatApiError('The chat service returned invalid message history.');
  }
  return { items: result.items, next_cursor: result.next_cursor };
}

export async function sendChatMessage(
  token: string,
  appVersion: string,
  chatId: string,
  message: PendingChatMessage,
): Promise<SendChatMessageResult> {
  const result: unknown = await requestChat(
    `/v1/chats/${encodeURIComponent(chatId)}/messages`,
    token,
    appVersion,
    {
      method: 'POST',
      body: {
        content: message.content,
        client_message_id: message.clientMessageId,
      },
    },
  );
  if (
    !isRecord(result)
    || !isChatMessage(result.user_message)
    || !isChatMessage(result.assistant_message)
  ) {
    throw new ChatApiError('The chat service returned an invalid assistant response.');
  }
  return {
    user_message: result.user_message,
    assistant_message: result.assistant_message,
  };
}

export async function deleteChat(token: string, appVersion: string, chatId: string): Promise<void> {
  await requestChat(
    `/v1/chats/${encodeURIComponent(chatId)}`,
    token,
    appVersion,
    { method: 'DELETE' },
  );
}

export function appVersionMeetsMinimum(version: string, minimum: string): boolean {
  const parse = (value: string): number[] | null => {
    const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value);
    return match ? match.slice(1).map(Number) : null;
  };
  const currentParts = parse(version);
  const minimumParts = parse(minimum);
  if (!currentParts || !minimumParts) {
    throw new ChatApiError('The chat service returned an invalid minimum app version.');
  }
  for (let index = 0; index < currentParts.length; index += 1) {
    if (currentParts[index] > minimumParts[index]) return true;
    if (currentParts[index] < minimumParts[index]) return false;
  }
  return true;
}

export function getChatErrorMessage(error: unknown): string {
  if (!(error instanceof ChatApiError)) {
    return 'Something went wrong. Please try again.';
  }
  if (error.code === 'unauthorized' || error.status === 401) {
    return 'Your session expired. Please sign in again.';
  }
  if (error.code === 'app_update_required' || error.status === 426) {
    return 'Update the app to continue using the AI assistant.';
  }
  if (error.status === 422) return error.message.replace(/\s*\(422\)$/, '');
  if (error.status === 429 && error.code !== 'request_in_progress') {
    return 'You have reached the chat usage limit. Please wait before retrying.';
  }
  if (error.status === 502 || error.status === 503 || error.status === 504) {
    return 'The assistant is temporarily unavailable. Please retry your message.';
  }
  switch (error.code) {
    case 'unauthorized':
      return 'Your session expired. Please sign in again.';
    case 'not_found':
      return 'The conversation could not be loaded. Please try again.';
    case 'app_update_required':
      return 'Update the app to continue using the AI assistant.';
    case 'rate_limited':
      return 'You have reached the chat usage limit. Please try again later.';
    case 'request_in_progress':
      return 'A reply is already being generated. Please wait before retrying.';
    case 'network_error':
      return 'Could not connect to the chat service. Check your connection and retry.';
    case 'request_timeout':
      return 'The chat service did not respond in time. Check your connection and try again.';
    case 'llm_unavailable':
    case 'llm_timeout':
      return 'The assistant is temporarily unavailable. Please retry your message.';
    case 'service_busy':
      return 'The chat service is busy. Please retry your message later.';
    case 'chatbot_disabled':
      return 'The AI assistant is temporarily unavailable.';
    case 'validation_error':
      return error.message;
    default:
      return error.status === undefined ? error.message : 'Could not complete the chat request. Please try again.';
  }
}
