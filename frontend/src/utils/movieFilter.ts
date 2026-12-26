import type { FilterFormState, Movie, SortDirection, SortField } from '../types/movie';

export interface FilterResult {
  items: Movie[];
  rangeError: string | null;
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') {
    return null;
  }
  const num = Number(trimmed);
  return Number.isNaN(num) ? null : num;
}

export function filterAndSortMovies(
  movies: Movie[],
  filters: FilterFormState,
  sortField: SortField,
  sortDirection: SortDirection,
): FilterResult {
  const minDuration = parseOptionalNumber(filters.minDuration);
  const maxDuration = parseOptionalNumber(filters.maxDuration);
  if (minDuration !== null && maxDuration !== null && minDuration > maxDuration) {
    return { items: [], rangeError: '再生時間の最小値は最大値以下で指定してください。' };
  }

  const minFavorite = parseOptionalNumber(filters.minFavoriteLevel);
  const maxFavorite = parseOptionalNumber(filters.maxFavoriteLevel);
  if (minFavorite !== null && maxFavorite !== null && minFavorite > maxFavorite) {
    return { items: [], rangeError: 'お気に入り度の最小値は最大値以下で指定してください。' };
  }

  if (filters.createdFrom && filters.createdTo && filters.createdFrom > filters.createdTo) {
    return { items: [], rangeError: '作成日（From）は作成日（To）以前の日付を指定してください。' };
  }

  const minAccess = parseOptionalNumber(filters.minAccessCount);
  const tokens = filters.q
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  const hasStatsFilter = filters.hasStats === '' ? null : filters.hasStats === 'true';
  const uncensoredFilter = filters.uncensoredFlag === '' ? null : Number(filters.uncensoredFlag);
  const mosaicFilter =
    filters.mosaicRemovalFlag === '' ? null : Number(filters.mosaicRemovalFlag);

  const filtered = movies.filter((movie) => {
    if (tokens.length > 0) {
      const titleLower = movie.title.toLowerCase();
      const keywordsLower = movie.keywords ? movie.keywords.toLowerCase() : '';
      for (const token of tokens) {
        if (!titleLower.includes(token) && !keywordsLower.includes(token)) {
          return false;
        }
      }
    }
    if (hasStatsFilter !== null && movie.hasStats !== hasStatsFilter) {
      return false;
    }
    if (uncensoredFilter !== null && movie.uncensoredFlag !== uncensoredFilter) {
      return false;
    }
    if (mosaicFilter !== null && movie.mosaicRemovalFlag !== mosaicFilter) {
      return false;
    }
    const duration = movie.duration ?? 0;
    if (minDuration !== null && duration < minDuration) {
      return false;
    }
    if (maxDuration !== null && duration > maxDuration) {
      return false;
    }
    if (minFavorite !== null && movie.favoriteLevel < minFavorite) {
      return false;
    }
    if (maxFavorite !== null && movie.favoriteLevel > maxFavorite) {
      return false;
    }
    if (minAccess !== null && movie.accessCount < minAccess) {
      return false;
    }
    if (filters.createdFrom && (!movie.createdate || movie.createdate < filters.createdFrom)) {
      return false;
    }
    if (filters.createdTo && (!movie.createdate || movie.createdate > filters.createdTo)) {
      return false;
    }
    return true;
  });

  const dir = sortDirection === 'asc' ? 1 : -1;
  const sorted = [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (sortField) {
      case 'id':
        cmp = a.id - b.id;
        break;
      case 'uid':
        cmp = a.uid.localeCompare(b.uid);
        break;
      case 'title':
        cmp = a.title.localeCompare(b.title, 'ja');
        break;
      case 'createdate':
        cmp = (a.createdate ?? '').localeCompare(b.createdate ?? '');
        break;
      case 'duration':
        cmp = (a.duration ?? 0) - (b.duration ?? 0);
        break;
      case 'accessCount':
        cmp = a.accessCount - b.accessCount;
        break;
      case 'favoriteLevel':
        cmp = a.favoriteLevel - b.favoriteLevel;
        break;
    }
    if (cmp !== 0) {
      return cmp * dir;
    }
    return b.id - a.id;
  });

  return { items: sorted, rangeError: null };
}
