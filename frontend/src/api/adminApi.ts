import type {
  AdminJob,
  AdminStatus,
  DuplicateScanRequest,
  DuplicateScanResult,
  DuplicateTrashRequest,
  DuplicateTrashResponse,
  MovieCleanupExecuteResponse,
  MovieRegisterJobRequest,
  PictureRegisterJobRequest,
  ThumbnailDeleteOrphansResponse,
  ThumbnailDiff,
  ThumbnailFailure,
  ThumbnailGenerateJobRequest,
} from '../types/admin';
import type { ProblemDetail, SearchPreset } from '../types/movie';
import type { UiAnimationLevel, UiThemeId } from '../types/theme';
import type { VlcScenario } from '../types/vlcScenario';
import { ApiError } from './movieApi';

const DEFAULT_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(
  /\/+$/,
  '',
);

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
        `管理 API の実行に失敗しました (HTTP ${response.status})。`,
      );
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const adminApi = {
  getStatus(baseUrl?: string): Promise<AdminStatus> {
    return requestJson<AdminStatus>('/api/v1/admin/status', { method: 'GET' }, baseUrl);
  },

  listJobs(baseUrl?: string): Promise<AdminJob[]> {
    return requestJson<AdminJob[]>('/api/v1/admin/jobs', { method: 'GET' }, baseUrl);
  },

  getJob(jobId: string, baseUrl?: string): Promise<AdminJob> {
    return requestJson<AdminJob>(
      `/api/v1/admin/jobs/${encodeURIComponent(jobId)}`,
      { method: 'GET' },
      baseUrl,
    );
  },

  cancelJob(jobId: string, baseUrl?: string): Promise<AdminJob> {
    return requestJson<AdminJob>(
      `/api/v1/admin/jobs/${encodeURIComponent(jobId)}/cancel`,
      { method: 'POST' },
      baseUrl,
    );
  },

  startPictureUnzip(baseUrl?: string): Promise<AdminJob> {
    return requestJson<AdminJob>(
      '/api/v1/admin/jobs/pictures-unzip',
      { method: 'POST' },
      baseUrl,
    );
  },

  startPictureRegister(
    payload: PictureRegisterJobRequest,
    baseUrl?: string,
  ): Promise<AdminJob> {
    return requestJson<AdminJob>(
      '/api/v1/admin/jobs/pictures-register',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  startPictureUnzipAndRegister(baseUrl?: string): Promise<AdminJob> {
    return requestJson<AdminJob>(
      '/api/v1/admin/jobs/pictures-unzip-and-register',
      { method: 'POST' },
      baseUrl,
    );
  },

  getThumbnailDiff(baseUrl?: string): Promise<ThumbnailDiff> {
    return requestJson<ThumbnailDiff>('/api/v1/admin/thumbnails/diff', { method: 'GET' }, baseUrl);
  },

  deleteOrphanedThumbnails(baseUrl?: string): Promise<ThumbnailDeleteOrphansResponse> {
    return requestJson<ThumbnailDeleteOrphansResponse>(
      '/api/v1/admin/thumbnails/delete-orphans',
      { method: 'POST' },
      baseUrl,
    );
  },

  startMovieCleanupScan(baseUrl?: string): Promise<AdminJob> {
    return requestJson<AdminJob>(
      '/api/v1/admin/jobs/movies-cleanup-scan',
      { method: 'POST' },
      baseUrl,
    );
  },

  executeMovieCleanup(baseUrl?: string): Promise<MovieCleanupExecuteResponse> {
    return requestJson<MovieCleanupExecuteResponse>(
      '/api/v1/admin/movies/cleanup-execute',
      { method: 'POST' },
      baseUrl,
    );
  },

  startMovieRegister(payload: MovieRegisterJobRequest, baseUrl?: string): Promise<AdminJob> {
    return requestJson<AdminJob>(
      '/api/v1/admin/jobs/movies-register',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  startThumbnailGenerate(
    payload: ThumbnailGenerateJobRequest,
    baseUrl?: string,
  ): Promise<AdminJob> {
    return requestJson<AdminJob>(
      '/api/v1/admin/jobs/thumbnails-generate',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  startMovieRegisterAndThumbnails(
    payload: MovieRegisterJobRequest,
    baseUrl?: string,
  ): Promise<AdminJob> {
    return requestJson<AdminJob>(
      '/api/v1/admin/jobs/movies-register-and-thumbnails',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  getSearchPresets(baseUrl?: string): Promise<SearchPreset[]> {
    return requestJson<SearchPreset[]>('/api/v1/search-presets', { method: 'GET' }, baseUrl);
  },

  updateSearchPresets(items: SearchPreset[], baseUrl?: string): Promise<SearchPreset[]> {
    return requestJson<SearchPreset[]>(
      '/api/v1/admin/search-presets',
      { method: 'PUT', body: JSON.stringify({ items }) },
      baseUrl,
    );
  },

  getUiTheme(baseUrl?: string): Promise<{ theme: string; animation?: string }> {
    return requestJson<{ theme: string; animation?: string }>(
      '/api/v1/ui-theme',
      { method: 'GET' },
      baseUrl,
    );
  },

  updateUiTheme(
    theme: UiThemeId,
    animation?: UiAnimationLevel,
    baseUrl?: string,
  ): Promise<{ theme: string; animation?: string }> {
    return requestJson<{ theme: string; animation?: string }>(
      '/api/v1/admin/ui-theme',
      { method: 'PUT', body: JSON.stringify(animation ? { theme, animation } : { theme }) },
      baseUrl,
    );
  },

  getVlcScenarios(baseUrl?: string): Promise<VlcScenario[]> {
    return requestJson<VlcScenario[]>('/api/v1/vlc-scenarios', { method: 'GET' }, baseUrl);
  },

  updateVlcScenarios(items: VlcScenario[], baseUrl?: string): Promise<VlcScenario[]> {
    return requestJson<VlcScenario[]>(
      '/api/v1/admin/vlc-scenarios',
      { method: 'PUT', body: JSON.stringify({ items }) },
      baseUrl,
    );
  },

  startDuplicateScan(payload: DuplicateScanRequest, baseUrl?: string): Promise<AdminJob> {
    return requestJson<AdminJob>(
      '/api/v1/admin/jobs/movies-duplicate-scan',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  getLatestDuplicateScan(baseUrl?: string): Promise<DuplicateScanResult> {
    return requestJson<DuplicateScanResult>(
      '/api/v1/admin/duplicates/latest',
      { method: 'GET' },
      baseUrl,
    );
  },

  trashDuplicateMovie(
    payload: DuplicateTrashRequest,
    baseUrl?: string,
  ): Promise<DuplicateTrashResponse> {
    return requestJson<DuplicateTrashResponse>(
      '/api/v1/admin/duplicates/trash',
      { method: 'POST', body: JSON.stringify(payload) },
      baseUrl,
    );
  },

  listThumbnailFailures(baseUrl?: string): Promise<ThumbnailFailure[]> {
    return requestJson<ThumbnailFailure[]>(
      '/api/v1/admin/thumbnails/failures',
      { method: 'GET' },
      baseUrl,
    );
  },

  removeThumbnailFailure(uid: string, baseUrl?: string): Promise<void> {
    return requestJson<void>(
      `/api/v1/admin/thumbnails/failures/${encodeURIComponent(uid)}`,
      { method: 'DELETE' },
      baseUrl,
    );
  },

  clearAllThumbnailFailures(baseUrl?: string): Promise<{ clearedCount: number }> {
    return requestJson<{ clearedCount: number }>(
      '/api/v1/admin/thumbnails/failures',
      { method: 'DELETE' },
      baseUrl,
    );
  },
};
