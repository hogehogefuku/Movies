import type { MovieSearchParams } from '../types/movie';

const DEFAULT_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080').replace(
  /\/+$/,
  '',
);

const DEFAULT_THUMBNAIL_BASE = (
  import.meta.env.VITE_THUMBNAIL_BASE_URL ?? 'http://192.168.1.100/thumbnails'
).replace(/\/+$/, '');

const DEFAULT_VIDEO_PROTOCOL = (import.meta.env.VITE_VIDEO_PROTOCOL ?? 'vlc')
  .replace(/:+$/, '')
  .trim();

export function buildThumbnailUrl(uid: string, baseUrl: string = DEFAULT_THUMBNAIL_BASE): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  return `${normalizedBase}/${encodeURIComponent(uid)}.jpg`;
}

export function buildMovieStreamUrl(movieId: number, baseUrl: string = DEFAULT_API_BASE): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  return `${normalizedBase}/api/v1/movies/${movieId}/stream`;
}

export function buildMovieTranscodeUrl(
  movieId: number,
  startSeconds = 0,
  baseUrl: string = DEFAULT_API_BASE,
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const safeStart = Math.max(0, Math.floor(startSeconds));
  const query = safeStart > 0 ? `?start=${safeStart}` : '';
  return `${normalizedBase}/api/v1/movies/${movieId}/transcode${query}`;
}

export function buildMovieHlsUrl(
  movieId: number,
  mode: 'audio' | 'full',
  startSeconds = 0,
  baseUrl: string = DEFAULT_API_BASE,
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const safeStart = Math.max(0, Math.floor(startSeconds));
  return `${normalizedBase}/api/v1/movies/${movieId}/hls/${mode}/${safeStart}/index.m3u8`;
}

export function isBrowserStreamablePath(filePath: string | null | undefined): boolean {
  if (!filePath) {
    return false;
  }
  const lower = filePath.trim().toLowerCase();
  return lower.endsWith('.mp4') || lower.endsWith('.m4v');
}

const TRANSCODE_EXTENSIONS = ['.wmv', '.avi', '.mkv', '.mov', '.flv', '.mpg', '.mpeg'];

export function isTranscodeStreamablePath(filePath: string | null | undefined): boolean {
  if (!filePath) {
    return false;
  }
  const lower = filePath.trim().toLowerCase();
  return TRANSCODE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function buildVlcLaunchUrl(
  filePath: string,
  startTimeSeconds?: number,
  protocol: string = DEFAULT_VIDEO_PROTOCOL,
): string {
  const cleanProtocol = protocol.replace(/:+$/, '').trim() || 'vlc';
  const rawArg =
    startTimeSeconds != null && startTimeSeconds > 0
      ? `${filePath} --start-time=${Math.floor(startTimeSeconds)}`
      : filePath;
  return `${cleanProtocol}:${encodeURIComponent(rawArg)}`;
}

export interface VlcGridEntry {
  filePath: string;
  startTimeSeconds?: number;
}

export function buildVlcSameMovieGridEntries(
  filePath: string,
  durationSeconds?: number | null,
  count = 6,
): VlcGridEntry[] {
  const safeCount = Math.max(1, count);
  const segments = safeCount + 1; // 7 segments for 6 windows: play segments 2..7 (1/7 .. 6/7)
  const validDuration =
    durationSeconds != null && Number.isFinite(durationSeconds) && durationSeconds >= 60
      ? durationSeconds
      : 0;
  return Array.from({ length: safeCount }, (_, idx) => {
    const startTimeSeconds =
      validDuration > 0 ? Math.floor((validDuration * (idx + 1)) / segments) : 0;
    return startTimeSeconds > 0 ? { filePath, startTimeSeconds } : { filePath };
  });
}

export function buildVlcMultiMovieGridEntries(
  movies: readonly { path: string | null; duration: number | null }[],
  skipIntro: boolean,
): VlcGridEntry[] {
  const entries: VlcGridEntry[] = [];
  for (const movie of movies) {
    if (!movie.path || movie.path.trim().length === 0) {
      continue;
    }
    const validDuration =
      skipIntro &&
      movie.duration != null &&
      Number.isFinite(movie.duration) &&
      movie.duration >= 60
        ? movie.duration
        : 0;
    const startTimeSeconds = validDuration > 0 ? Math.floor(validDuration * 0.2) : 0;
    entries.push(
      startTimeSeconds > 0
        ? { filePath: movie.path, startTimeSeconds }
        : { filePath: movie.path },
    );
  }
  return entries;
}

export function buildVlcGridLaunchUrl(
  entries: readonly VlcGridEntry[],
  protocol: string = DEFAULT_VIDEO_PROTOCOL,
): string {
  const cleanProtocol = protocol.replace(/:+$/, '').trim() || 'vlc';
  const serialized = entries
    .filter((entry) => entry.filePath.trim().length > 0)
    .map((entry) =>
      entry.startTimeSeconds != null && entry.startTimeSeconds > 0
        ? `${entry.filePath} --start-time=${Math.floor(entry.startTimeSeconds)}`
        : entry.filePath,
    )
    .join('||');
  return `${cleanProtocol}:${encodeURIComponent(`GRID6||${serialized}`)}`;
}

export function buildVlcCloseAllUrl(protocol: string = DEFAULT_VIDEO_PROTOCOL): string {
  const cleanProtocol = protocol.replace(/:+$/, '').trim() || 'vlc';
  return `${cleanProtocol}:CLOSE_ALL`;
}

export function isAppleMobileDevice(
  nav: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> | undefined = typeof navigator !==
  'undefined'
    ? navigator
    : undefined,
): boolean {
  if (!nav) {
    return false;
  }
  const ua = nav.userAgent ?? '';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return true;
  }
  // iPadOS 13+ Safari reports "Macintosh" in userAgent & "MacIntel" in platform with touch points > 1
  const maxTouchPoints = nav.maxTouchPoints ?? 0;
  if (maxTouchPoints > 1 && (nav.platform === 'MacIntel' || /Macintosh/i.test(ua))) {
    return true;
  }
  return false;
}

export function canUseVlcPlayback(
  nav?: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'>,
): boolean {
  return !isAppleMobileDevice(nav);
}

export type AccessTier = 'gold' | 'silver' | 'bronze' | 'none';

export function getAccessTier(accessCount: number | null | undefined): AccessTier {
  const count = accessCount ?? 0;
  if (count > 50) {
    return 'gold';
  }
  if (count > 30) {
    return 'silver';
  }
  if (count > 15) {
    return 'bronze';
  }
  return 'none';
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds) || seconds < 0) {
    return '-';
  }
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(secs)}`;
  }
  return `${pad(minutes)}:${pad(secs)}`;
}

export function splitKeywords(keywords: string | null | undefined): string[] {
  if (!keywords) {
    return [];
  }
  return keywords
    .split(/[,、\s]+/)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
}

export function buildMovieSearchQuery(params: MovieSearchParams): string {
  const sp = new URLSearchParams();
  if (params.q && params.q.trim().length > 0) {
    sp.set('q', params.q.trim());
  }
  if (params.uncensoredFlag !== undefined) {
    sp.set('uncensoredFlag', String(params.uncensoredFlag));
  }
  if (params.mosaicRemovalFlag !== undefined) {
    sp.set('mosaicRemovalFlag', String(params.mosaicRemovalFlag));
  }
  if (params.minDuration !== undefined) {
    sp.set('minDuration', String(params.minDuration));
  }
  if (params.maxDuration !== undefined) {
    sp.set('maxDuration', String(params.maxDuration));
  }
  if (params.minFavoriteLevel !== undefined) {
    sp.set('minFavoriteLevel', String(params.minFavoriteLevel));
  }
  if (params.maxFavoriteLevel !== undefined) {
    sp.set('maxFavoriteLevel', String(params.maxFavoriteLevel));
  }
  if (params.minAccessCount !== undefined) {
    sp.set('minAccessCount', String(params.minAccessCount));
  }
  if (params.createdFrom) {
    sp.set('createdFrom', params.createdFrom);
  }
  if (params.createdTo) {
    sp.set('createdTo', params.createdTo);
  }
  if (params.hasStats !== undefined) {
    sp.set('hasStats', String(params.hasStats));
  }
  if (params.page !== undefined) {
    sp.set('page', String(params.page));
  }
  if (params.size !== undefined) {
    sp.set('size', String(params.size));
  }
  if (params.sort) {
    sp.set('sort', params.sort);
  }
  return sp.toString();
}

export function getVisiblePages(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 1) {
    return totalPages === 1 ? [0] : [];
  }
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i);
  }
  const pages: (number | 'ellipsis')[] = [0];
  const start = Math.max(1, currentPage - 1);
  const end = Math.min(totalPages - 2, currentPage + 1);
  if (start > 1) {
    pages.push('ellipsis');
  }
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (end < totalPages - 2) {
    pages.push('ellipsis');
  }
  pages.push(totalPages - 1);
  return pages;
}
