import { describe, expect, it } from 'vitest';
import { INITIAL_FILTER_STATE, type Movie } from '../types/movie';
import { filterAndSortMovies } from './movieFilter';

const SAMPLE_MOVIES: Movie[] = [
  {
    id: 1,
    uid: 'u-1',
    title: 'Space Odyssey',
    path: '/1.mp4',
    createdate: '2026-01-10',
    uncensoredFlag: 1,
    mosaicRemovalFlag: 0,
    duration: 3600,
    accessCount: 12,
    favoriteLevel: 5,
    keywords: 'sci-fi, classic',
    hasStats: true,
  },
  {
    id: 2,
    uid: 'u-2',
    title: 'Ocean Planet',
    path: '/2.mp4',
    createdate: '2026-06-15',
    uncensoredFlag: 0,
    mosaicRemovalFlag: 1,
    duration: 1200,
    accessCount: 3,
    favoriteLevel: 2,
    keywords: 'nature, space',
    hasStats: true,
  },
  {
    id: 3,
    uid: 'u-3',
    title: 'Plain Clip',
    path: '/3.mp4',
    createdate: '2026-12-01',
    uncensoredFlag: 0,
    mosaicRemovalFlag: 0,
    duration: 600,
    accessCount: 0,
    favoriteLevel: 0,
    keywords: null,
    hasStats: false,
  },
];

describe('filterAndSortMovies', () => {
  it('filters incrementally by case-insensitive title and keywords with AND tokens', () => {
    const res1 = filterAndSortMovies(
      SAMPLE_MOVIES,
      { ...INITIAL_FILTER_STATE, q: 'SPACE' },
      'id',
      'desc',
    );
    expect(res1.rangeError).toBeNull();
    expect(res1.items.map((m) => m.id)).toEqual([2, 1]);

    const res2 = filterAndSortMovies(
      SAMPLE_MOVIES,
      { ...INITIAL_FILTER_STATE, q: 'space classic' },
      'id',
      'desc',
    );
    expect(res2.items.map((m) => m.id)).toEqual([1]);
  });

  it('applies stats, flags, duration, favorite, access, and date filters', () => {
    const res = filterAndSortMovies(
      SAMPLE_MOVIES,
      {
        ...INITIAL_FILTER_STATE,
        hasStats: 'true',
        uncensoredFlag: '1',
        minDuration: '3000',
        maxDuration: '4000',
        minFavoriteLevel: '4',
        maxFavoriteLevel: '10',
        minAccessCount: '10',
        createdFrom: '2026-01-01',
        createdTo: '2026-02-01',
      },
      'favoriteLevel',
      'desc',
    );
    expect(res.items.map((m) => m.id)).toEqual([1]);

    const noStats = filterAndSortMovies(
      SAMPLE_MOVIES,
      { ...INITIAL_FILTER_STATE, hasStats: 'false' },
      'id',
      'asc',
    );
    expect(noStats.items.map((m) => m.id)).toEqual([3]);
  });

  it('returns rangeError when min exceeds max', () => {
    expect(
      filterAndSortMovies(
        SAMPLE_MOVIES,
        { ...INITIAL_FILTER_STATE, minDuration: '500', maxDuration: '100' },
        'id',
        'desc',
      ).rangeError,
    ).not.toBeNull();
    expect(
      filterAndSortMovies(
        SAMPLE_MOVIES,
        { ...INITIAL_FILTER_STATE, minFavoriteLevel: '8', maxFavoriteLevel: '3' },
        'id',
        'desc',
      ).rangeError,
    ).not.toBeNull();
    expect(
      filterAndSortMovies(
        SAMPLE_MOVIES,
        { ...INITIAL_FILTER_STATE, createdFrom: '2026-12-01', createdTo: '2026-01-01' },
        'id',
        'desc',
      ).rangeError,
    ).not.toBeNull();
  });

  it('sorts by accessCount and title', () => {
    const byAccess = filterAndSortMovies(SAMPLE_MOVIES, INITIAL_FILTER_STATE, 'accessCount', 'desc');
    expect(byAccess.items.map((m) => m.id)).toEqual([1, 2, 3]);

    const byTitle = filterAndSortMovies(SAMPLE_MOVIES, INITIAL_FILTER_STATE, 'title', 'asc');
    expect(byTitle.items.map((m) => m.id)).toEqual([2, 3, 1]);
  });
});
