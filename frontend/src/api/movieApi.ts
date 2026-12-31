import type {
  Movie,
  MovieCreateRequest,
  MovieSearchParams,
  MovieStatsRequest,
  MovieStreamInfo,
  MovieUpdateRequest,
  PageResponse,
  ProblemDetail,
  ValidationErrorDetail,
} from '../types/movie';
import type { MoviePlayHistoryItem, PlayHistorySource } from '../types/playHistory';
import { buildMovieSearchQuery } from '../utils/format';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly errors: ValidationErrorDetail[];

  constructor(status: number, code: string, message: string, errors: ValidationErrorDetail[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
}

const DEFAULT_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(
  /\/+$/,
  '',
);

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as ProblemDetail;
    return new ApiError(
      response.status,
      body.code ?? 'API_ERROR',
      body.detail ?? body.title ?? `HTTP ${response.status} エラーが発生しました。`,
      body.errors ?? [],
    );
  } catch {
    return new ApiError(
      response.status,
      'HTTP_ERROR',
      `サーバーとの通信でエラーが発生しました (HTTP ${response.status})。`,
    );
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  baseUrl: string = DEFAULT_API_BASE,
): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export const movieApi = {
  findAll(baseUrl?: string): Promise<Movie[]> {
    return requestJson<Movie[]>('/api/v1/movies/all', { method: 'GET' }, baseUrl);
  },

  search(params: MovieSearchParams, baseUrl?: string): Promise<PageResponse<Movie>> {
    const qs = buildMovieSearchQuery(params);
    const suffix = qs ? `?${qs}` : '';
    return requestJson<PageResponse<Movie>>(`/api/v1/movies${suffix}`, { method: 'GET' }, baseUrl);
  },

  findById(id: number, baseUrl?: string): Promise<Movie> {
    return requestJson<Movie>(`/api/v1/movies/${id}`, { method: 'GET' }, baseUrl);
  },

  getStreamInfo(id: number, baseUrl?: string): Promise<MovieStreamInfo> {
    return requestJson<MovieStreamInfo>(
      `/api/v1/movies/${id}/stream-info`,
      { method: 'GET' },
      baseUrl,
    );
  },

  create(payload: MovieCreateRequest, baseUrl?: string): Promise<Movie> {
    return requestJson<Movie>(
      '/api/v1/movies',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  update(id: number, payload: MovieUpdateRequest, baseUrl?: string): Promise<Movie> {
    return requestJson<Movie>(
      `/api/v1/movies/${id}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  delete(id: number, baseUrl?: string): Promise<void> {
    return requestJson<void>(`/api/v1/movies/${id}`, { method: 'DELETE' }, baseUrl);
  },

  upsertStats(uid: string, payload: MovieStatsRequest, baseUrl?: string): Promise<Movie> {
    return requestJson<Movie>(
      `/api/v1/movies/${encodeURIComponent(uid)}/stats`,
      { method: 'PUT', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  incrementAccess(uid: string, baseUrl?: string): Promise<Movie> {
    return requestJson<Movie>(
      `/api/v1/movies/${encodeURIComponent(uid)}/access`,
      { method: 'POST' },
      baseUrl,
    );
  },

  getPlayHistory(baseUrl?: string): Promise<MoviePlayHistoryItem[]> {
    return requestJson<MoviePlayHistoryItem[]>('/api/v1/play-history', { method: 'GET' }, baseUrl);
  },

  recordPlayHistory(
    uids: string[],
    source: PlayHistorySource,
    baseUrl?: string,
  ): Promise<void> {
    return requestJson<void>(
      '/api/v1/play-history',
      { method: 'POST', body: JSON.stringify({ uids, source }) },
      baseUrl,
    );
  },

  deletePlayHistoryItem(historyId: number, baseUrl?: string): Promise<void> {
    return requestJson<void>(
      `/api/v1/play-history/${historyId}`,
      { method: 'DELETE' },
      baseUrl,
    );
  },

  clearPlayHistory(baseUrl?: string): Promise<{ deletedCount: number }> {
    return requestJson<{ deletedCount: number }>(
      '/api/v1/play-history',
      { method: 'DELETE' },
      baseUrl,
    );
  },
};
