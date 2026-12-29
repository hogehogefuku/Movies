export interface AdminStatus {
  movieCount: number;
  movieStatsCount: number;
  pictureCount: number;
  pictureStatsCount: number;
  thumbnailCount: number;
  pendingZipCount: number;
  ffmpegAvailable: boolean;
  picturesRootAccessible: boolean;
  thumbnailsDirAccessible: boolean;
}

export type AdminJobStatus = 'RUNNING' | 'COMPLETED' | 'CANCELLED' | 'FAILED';

export interface AdminJob {
  jobId: string;
  type: string;
  title: string;
  status: AdminJobStatus;
  processed: number;
  total: number;
  startedAt: string;
  finishedAt: string | null;
  errorMessage: string | null;
  summary: Record<string, unknown>;
  logs: string[];
}

export type PictureRegisterMode = 'all' | 'days' | 'day';

export interface PictureRegisterJobRequest {
  mode: PictureRegisterMode;
  days?: number;
  day?: string;
  prune?: boolean;
}

export type MovieRegisterMode = 'unregistered' | 'days' | 'day' | 'all' | 'uid';

export interface MovieRegisterJobRequest {
  mode: MovieRegisterMode;
  days?: number;
  day?: string;
  uid?: string;
}

export type ThumbnailGenerateMode = 'missing' | 'days' | 'day' | 'all' | 'uid';

export interface ThumbnailGenerateJobRequest {
  mode: ThumbnailGenerateMode;
  days?: number;
  day?: string;
  uid?: string;
  overwrite?: boolean;
}

export interface MissingThumbnailItem {
  id: number;
  uid: string;
  title: string;
}

export interface OrphanedThumbnailItem {
  uid: string;
  fileName: string;
}

export interface ThumbnailDiff {
  dbCount: number;
  fileCount: number;
  matchedCount: number;
  missingCount: number;
  orphanedCount: number;
  missingItems: MissingThumbnailItem[];
  orphanedItems: OrphanedThumbnailItem[];
}

export interface ThumbnailDeleteOrphansResponse {
  deletedCount: number;
  failedCount: number;
  failedFiles: string[];
}

export interface MovieCleanupExecuteResponse {
  deletedMovieInfoCount: number;
  deletedMovieStatsCount: number;
}

export interface CleanupMissingMoviePreview {
  id: number;
  uid: string;
  title: string;
}

export interface CleanupUnregisteredFilePreview {
  fileName: string;
  path: string;
  uid: string;
}
