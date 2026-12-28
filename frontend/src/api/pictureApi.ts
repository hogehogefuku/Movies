import type { ProblemDetail } from '../types/movie';
import type {
  Picture,
  PictureBrowseResponse,
  PicturePagesResponse,
  PictureStatsRequest,
} from '../types/picture';
import { ApiError } from './movieApi';

const DEFAULT_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(
  /\/+$/,
  '',
);

export function buildPictureFileUrl(
  relativePath: string,
  thumb = false,
  baseUrl: string = DEFAULT_API_BASE,
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const sp = new URLSearchParams({ path: relativePath });
  if (thumb) {
    sp.set('thumb', 'true');
  }
  return `${normalizedBase}/api/v1/pictures/file?${sp.toString()}`;
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
  baseUrl: string = DEFAULT_API_BASE,
): Promise<T> {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const response = await fetch(`${normalizedBase}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    try {
      const body = (await response.json()) as ProblemDetail;
      throw new ApiError(
        response.status,
        body.code ?? 'API_ERROR',
        body.detail ?? body.title ?? `HTTP ${response.status} エラーが発生しました。`,
        body.errors ?? [],
      );
    } catch (err) {
      if (err instanceof ApiError) {
        throw err;
      }
      throw new ApiError(
        response.status,
        'HTTP_ERROR',
        `静止画 API の取得に失敗しました (HTTP ${response.status})。`,
      );
    }
  }

  return (await response.json()) as T;
}

export const pictureApi = {
  findAll(baseUrl?: string): Promise<Picture[]> {
    return requestJson<Picture[]>('/api/v1/pictures/all', { method: 'GET' }, baseUrl);
  },

  getPages(id: number, includeAll = false, baseUrl?: string): Promise<PicturePagesResponse> {
    const query = includeAll ? '?includeAll=true' : '';
    return requestJson<PicturePagesResponse>(
      `/api/v1/pictures/${id}/pages${query}`,
      { method: 'GET' },
      baseUrl,
    );
  },

  upsertStats(uid: string, payload: PictureStatsRequest, baseUrl?: string): Promise<Picture> {
    return requestJson<Picture>(
      `/api/v1/pictures/${encodeURIComponent(uid)}/stats`,
      { method: 'PUT', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  incrementAccess(uid: string, baseUrl?: string): Promise<Picture> {
    return requestJson<Picture>(
      `/api/v1/pictures/${encodeURIComponent(uid)}/access`,
      { method: 'POST' },
      baseUrl,
    );
  },

  browse(relativePath = '', baseUrl?: string): Promise<PictureBrowseResponse> {
    const sp = new URLSearchParams();
    if (relativePath) {
      sp.set('path', relativePath);
    }
    const qs = sp.toString();
    return requestJson<PictureBrowseResponse>(
      `/api/v1/pictures/browse${qs ? `?${qs}` : ''}`,
      { method: 'GET' },
      baseUrl,
    );
  },
};
