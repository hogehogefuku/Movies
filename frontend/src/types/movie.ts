export interface Movie {
  id: number;
  uid: string;
  title: string;
  path: string | null;
  createdate: string | null;
  uncensoredFlag: number;
  mosaicRemovalFlag: number;
  duration: number | null;
  accessCount: number;
  favoriteLevel: number;
  keywords: string | null;
  hasStats: boolean;
}

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export type SortField =
  | 'id'
  | 'uid'
  | 'title'
  | 'createdate'
  | 'duration'
  | 'accessCount'
  | 'favoriteLevel';

export type SortDirection = 'asc' | 'desc';

export interface MovieSearchParams {
  q?: string;
  uncensoredFlag?: number;
  mosaicRemovalFlag?: number;
  minDuration?: number;
  maxDuration?: number;
  minFavoriteLevel?: number;
  maxFavoriteLevel?: number;
  minAccessCount?: number;
  createdFrom?: string;
  createdTo?: string;
  hasStats?: boolean;
  page?: number;
  size?: number;
  sort?: string;
}

export interface MovieCreateRequest {
  uid: string;
  title: string;
  path?: string | null;
  createdate?: string | null;
  uncensoredFlag?: number;
  mosaicRemovalFlag?: number;
  duration?: number;
}

export interface MovieUpdateRequest {
  title: string;
  path?: string | null;
  createdate?: string | null;
  uncensoredFlag: number;
  mosaicRemovalFlag: number;
  duration?: number;
}

export interface MovieStatsRequest {
  accessCount?: number;
  favoriteLevel: number;
  keywords?: string | null;
}

export interface ValidationErrorDetail {
  field: string;
  message: string;
}

export interface ProblemDetail {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  code?: string;
  timestamp?: string;
  errors?: ValidationErrorDetail[];
}

export interface SearchPreset {
  label: string;
  value: string;
}

export type StreamModeType = 'direct' | 'hls-audio-only' | 'hls-transcode' | 'unsupported';

export interface MovieStreamInfo {
  movieId: number;
  mode: StreamModeType;
  videoCodec: string | null;
  audioCodec: string | null;
  audioChannels: number | null;
  reason: string;
}

export type MosaicPathFilter = 'all' | 'only' | 'exclude';

export interface FilterFormState {
  q: string;
  mosaicPathFilter: MosaicPathFilter;
  hasStats: '' | 'true' | 'false';
  uncensoredFlag: '' | '0' | '1';
  mosaicRemovalFlag: '' | '0' | '1';
  minFavoriteLevel: string;
  maxFavoriteLevel: string;
  minAccessCount: string;
  minDuration: string;
  maxDuration: string;
  createdFrom: string;
  createdTo: string;
}

export const INITIAL_FILTER_STATE: FilterFormState = {
  q: '',
  mosaicPathFilter: 'all',
  hasStats: '',
  uncensoredFlag: '',
  mosaicRemovalFlag: '',
  minFavoriteLevel: '',
  maxFavoriteLevel: '',
  minAccessCount: '',
  minDuration: '',
  maxDuration: '',
  createdFrom: '',
  createdTo: '',
};
