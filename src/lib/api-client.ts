import { API_BASE_URL } from '@/constants/config';

export interface RequestOptions {
  token?: string;
  body?: unknown;
  method?: 'GET' | 'POST' | 'DELETE';
  baseUrl?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  unwrapData?: boolean;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly requestId?: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type ApiResponseErrorHandler = (status: number) => void | Promise<void>;

let apiResponseErrorHandler: ApiResponseErrorHandler | undefined;

export function registerApiResponseErrorHandler(handler: ApiResponseErrorHandler): () => void {
  apiResponseErrorHandler = handler;
  return () => {
    if (apiResponseErrorHandler === handler) apiResponseErrorHandler = undefined;
  };
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const baseUrl = options.baseUrl ?? API_BASE_URL;
  if (!baseUrl) {
    await apiResponseErrorHandler?.(503);
    throw new ApiError('', undefined, 'network_error');
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...options.headers,
      },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch {
    if (options.signal?.aborted) {
      await apiResponseErrorHandler?.(503);
      throw new ApiError('', undefined, 'request_timeout');
    }
    await apiResponseErrorHandler?.(503);
    throw new ApiError('', undefined, 'network_error');
  }

  let payload: unknown;
  try {
    const responseText = await response.text();
    if (responseText.trim()) {
      try {
        payload = JSON.parse(responseText);
      } catch {
        payload = responseText.trim();
      }
    }
  } catch {
    payload = undefined;
  }

  const envelope = isRecord(payload) ? payload : undefined;
  if (!response.ok || envelope?.success === false) {
    const apiError = isRecord(envelope?.error) ? envelope.error : undefined;
    const bodyMessage =
      typeof apiError?.message === 'string'
        ? apiError.message
        : typeof envelope?.message === 'string'
          ? envelope.message
        : typeof envelope?.error === 'string'
          ? envelope.error
          : typeof payload === 'string' && payload.length < 300 && !payload.includes('<html')
            ? payload
            : undefined;
    const operation = `${options.method ?? 'GET'} ${path}`;
    const retryAfter = response.headers.get('Retry-After');
    const retryAfterMs = retryAfter
      ? /^\d+$/.test(retryAfter)
        ? Number(retryAfter) * 1000
        : Math.max(0, Date.parse(retryAfter) - Date.now())
      : undefined;
    const error = new ApiError(
      response.status === 403 || response.status === 404 || response.status >= 500
        ? ''
        : bodyMessage
          ? `${bodyMessage} (${response.status})`
          : `${operation} failed with HTTP ${response.status}.`,
      response.status,
      typeof apiError?.code === 'string' ? apiError.code : undefined,
      typeof apiError?.request_id === 'string' ? apiError.request_id : undefined,
      retryAfterMs === undefined || !Number.isFinite(retryAfterMs) ? undefined : retryAfterMs,
    );
    if (response.status === 403 || response.status === 404 || response.status >= 500) {
      await apiResponseErrorHandler?.(response.status);
    }
    throw error;
  }

  if (response.status === 204) return undefined as T;
  if (options.unwrapData !== false && envelope && 'data' in envelope) return envelope.data as T;
  return payload as T;
}