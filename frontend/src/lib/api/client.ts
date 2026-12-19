import { apiErrorPayloadSchema } from '@/lib/schemas/api';
import type { ApiEnvelope } from '@/types';

const DEFAULT_API_BASE_URL = 'http://localhost:8000';

/**
 * Resolves the FastAPI backend origin from VITE_API_BASE_URL.
 * Normalizes trailing slashes and optional `/api` or `/api/v1` suffixes
 * so both `/health` and `/api/v1/...` construct valid URLs.
 */
export function resolveApiOrigin(): string {
  const raw = import.meta.env.VITE_API_BASE_URL as string | undefined;
  const trimmed = (raw && raw.trim().length > 0 ? raw.trim() : DEFAULT_API_BASE_URL).replace(/\/+$/, '');
  return trimmed.replace(/\/api(\/v1)?$/i, '');
}

export const API_ORIGIN = resolveApiOrigin();
export const API_V1_BASE = `${API_ORIGIN}/api/v1`;

/**
 * Resolves a backend-returned relative media/report URL (e.g. `/api/v1/storage/...`)
 * against `API_ORIGIN`, while leaving absolute `http(s):`, `data:`, and `blob:` URIs intact.
 */
export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  return `${API_ORIGIN}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
}

const AUTH_TOKEN_STORAGE_KEY = 'optigrade_access_token';
let unauthorizedListener: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  if (typeof window === 'undefined') return;
  if (token) {
    window.localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, token);
  } else {
    window.localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
  }
}

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
}

export function registerUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedListener = handler;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.requestId = params.requestId;
  }
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
  timeoutMs?: number;
  onUploadProgress?: (percent: number) => void;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const normalizedPath = path.startsWith('http')
    ? path
    : path.startsWith('/health')
      ? `${API_ORIGIN}${path}`
      : path.startsWith('/api/v1')
        ? `${API_ORIGIN}${path}`
        : `${API_V1_BASE}${path.startsWith('/') ? path : `/${path}`}`;

  const url = new URL(normalizedPath);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

function parseResponsePayload<T>(status: number, statusText: string, parsedBody: unknown): ApiEnvelope<T> {
  if (status === 401 && unauthorizedListener) {
    unauthorizedListener();
  }

  if (status < 200 || status >= 300) {
    const parsedError = apiErrorPayloadSchema.safeParse(parsedBody);
    if (parsedError.success) {
      throw new ApiClientError({
        status,
        code: parsedError.data.error.code,
        message: parsedError.data.error.message,
        details: parsedError.data.error.details,
        requestId: parsedError.data.request_id,
      });
    }

    const fallbackMessage =
      status === 401
        ? 'Session expired or unauthenticated. Please sign in again.'
        : status === 403
          ? 'You do not have permission to perform this action.'
          : statusText || 'Request failed. Please try again.';

    throw new ApiClientError({
      status,
      code: `HTTP_${status}`,
      message: fallbackMessage,
    });
  }

  if (parsedBody === null || parsedBody === undefined) {
    return { data: null as T };
  }

  if (typeof parsedBody === 'object' && 'data' in parsedBody) {
    return parsedBody as ApiEnvelope<T>;
  }

  return { data: parsedBody as T };
}

function uploadWithXhr<T>(
  url: string,
  formData: FormData,
  timeoutMs: number,
  onUploadProgress: (percent: number) => void,
  signal?: AbortSignal,
): Promise<ApiEnvelope<T>> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Accept', 'application/json');
    const token = getAuthToken();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }

    const handleAbort = () => xhr.abort();
    if (signal) {
      if (signal.aborted) {
        xhr.abort();
      } else {
        signal.addEventListener('abort', handleAbort, { once: true });
      }
    }

    const cleanup = () => {
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
    };

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onUploadProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      cleanup();
      let parsedBody: unknown = null;
      try {
        parsedBody = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        parsedBody = null;
      }

      try {
        resolve(parseResponsePayload<T>(xhr.status, xhr.statusText, parsedBody));
      } catch (err) {
        reject(err);
      }
    };

    xhr.ontimeout = () => {
      cleanup();
      reject(
        new ApiClientError({
          status: 408,
          code: 'REQUEST_TIMEOUT',
          message: 'The upload timed out or was cancelled.',
        }),
      );
    };

    xhr.onabort = () => {
      cleanup();
      reject(
        new ApiClientError({
          status: 408,
          code: 'REQUEST_CANCELLED',
          message: 'The upload was cancelled by the operator.',
        }),
      );
    };

    xhr.onerror = () => {
      cleanup();
      reject(
        new ApiClientError({
          status: 0,
          code: 'NETWORK_ERROR',
          message: 'Unable to reach the INSPECTRA backend service.',
        }),
      );
    };

    xhr.send(formData);
  });
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<ApiEnvelope<T>> {
  const {
    body,
    query,
    headers: customHeaders,
    timeoutMs = 20_000,
    signal,
    onUploadProgress,
    ...rest
  } = options;

  if (body instanceof FormData && onUploadProgress && typeof XMLHttpRequest !== 'undefined') {
    return uploadWithXhr<T>(
      buildUrl(path, query),
      body,
      timeoutMs,
      onUploadProgress,
      signal ?? undefined,
    );
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  const forwardAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', forwardAbort, { once: true });
    }
  }

  const headers = new Headers(customHeaders);
  headers.set('Accept', 'application/json');
  const token = getAuthToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let requestBody: BodyInit | undefined;
  if (body instanceof FormData) {
    // Do NOT manually set Content-Type for FormData; browser sets multipart boundary.
    requestBody = body;
  } else if (body !== undefined) {
    if (!headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    requestBody = JSON.stringify(body);
  }

  try {
    const response = await fetch(buildUrl(path, query), {
      ...rest,
      headers,
      body: requestBody,
      signal: controller.signal,
    });

    const contentType = response.headers.get('content-type') ?? '';
    const isJson = contentType.includes('application/json');
    const parsedBody = isJson ? await response.json().catch(() => null) : null;

    return parseResponsePayload<T>(response.status, response.statusText, parsedBody);
  } catch (err) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError({
        status: 408,
        code: 'REQUEST_TIMEOUT',
        message: 'The request timed out or was cancelled.',
      });
    }
    throw new ApiClientError({
      status: 0,
      code: 'NETWORK_ERROR',
      message: 'Unable to reach the OptiGrade backend service.',
    });
  } finally {
    window.clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', forwardAbort);
    }
  }
}
