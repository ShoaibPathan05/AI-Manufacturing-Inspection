export interface PaginationMeta {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface ApiEnvelope<T> {
  data: T;
  meta?: {
    request_id?: string;
    pagination?: PaginationMeta;
  };
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  request_id?: string;
}

export interface PaginationParams {
  page?: number;
  page_size?: number;
}
