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
  excludedCount: number;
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

export type DuplicateScanMode =
  | 'duration-thumbnail'
  | 'thumbnail-all'
  | 'code-title'
  | 'duration-only';

export interface DuplicateScanRequest {
  mode: DuplicateScanMode;
  durationToleranceSec?: number;
  minSimilarityPercent?: number;
  minDurationSec?: number;
  excludeMosaicPairs?: boolean;
  maxGroups?: number;
}

export interface DuplicateMovieItem {
  id: number;
  uid: string;
  title: string;
  path: string | null;
  extension: string;
  mosaicRemoval: boolean;
  duration: number | null;
  createdate: string | null;
  accessCount: number;
  favoriteLevel: number;
  keywords: string | null;
  fileSizeBytes: number | null;
  hasThumbnail: boolean;
}

export interface DuplicateGroup {
  groupKey: string;
  reasonLabel: string;
  similarityPercent: number | null;
  movies: DuplicateMovieItem[];
}

export interface DuplicateScanResult {
  mode: DuplicateScanMode | null;
  scannedAt: string | null;
  totalMoviesScanned: number;
  hashedThumbnailCount: number;
  totalGroupCount: number;
  returnedGroupCount: number;
  groups: DuplicateGroup[];
}

export interface DuplicateTrashRequest {
  targetMovieId: number;
  mergeIntoMovieId?: number | null;
}

export interface DuplicateTrashResponse {
  deletedMovieId: number;
  deletedUid: string;
  fileAction: 'MOVED_TO_TRASH' | 'NOT_FOUND';
  trashedPath: string | null;
  thumbnailDeleted: boolean;
  statsMerged: boolean;
  mergedIntoMovieId: number | null;
}

export interface ThumbnailFailure {
  movieId: number;
  uid: string;
  title: string;
  path: string | null;
  extension: string;
  duration: number | null;
  createdate: string | null;
  accessCount: number;
  favoriteLevel: number;
  fileSizeBytes: number | null;
  reason: string;
  failCount: number;
  failedAt: string | null;
}
