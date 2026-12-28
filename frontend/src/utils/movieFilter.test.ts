import { describe, expect, it } from 'vitest';
import { INITIAL_FILTER_STATE, type Movie } from '../types/movie';
import { filterAndSortMovies, parseSearchQuery } from './movieFilter';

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

describe('parseSearchQuery', () => {
  it('parses AND (space/&), OR (| with optional spaces and full-width), and NOT (-)', () => {
    expect(parseSearchQuery('A|B C -D')).toEqual({
      includeGroups: [['a', 'b'], ['c']],
      excludeTerms: ['d'],
    });
    expect(parseSearchQuery('A | B & C')).toEqual({
      includeGroups: [['a', 'b'], ['c']],
      excludeTerms: [],
    });
    expect(parseSearchQuery('東京｜大阪　映画')).toEqual({
      includeGroups: [['東京', '大阪'], ['映画']],
      excludeTerms: [],
    });
    expect(parseSearchQuery('space| -')).toEqual({
      includeGroups: [['space']],
      excludeTerms: [],
    });
    expect(parseSearchQuery('葉月麗||葉月 麗')).toEqual({
      includeGroups: [['葉月麗', '葉月 麗']],
      excludeTerms: [],
    });
    expect(parseSearchQuery(' ミッシェル||Michelle||ミシェル ')).toEqual({
      includeGroups: [['ミッシェル', 'michelle', 'ミシェル']],
      excludeTerms: [],
    });
  });
});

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

    const resAmp = filterAndSortMovies(
      SAMPLE_MOVIES,
      { ...INITIAL_FILTER_STATE, q: 'space&classic' },
      'id',
      'desc',
    );
    expect(resAmp.items.map((m) => m.id)).toEqual([1]);
  });

  it('supports OR (|) and NOT (-) combinations', () => {
    // OR: Odyssey OR Plain -> id 3, 1
    const orRes = filterAndSortMovies(
      SAMPLE_MOVIES,
      { ...INITIAL_FILTER_STATE, q: 'odyssey|plain' },
      'id',
      'desc',
    );
    expect(orRes.items.map((m) => m.id)).toEqual([3, 1]);

    // OR with spaces around pipe: nature | plain -> id 3, 2
    const orSpaced = filterAndSortMovies(
      SAMPLE_MOVIES,
      { ...INITIAL_FILTER_STATE, q: 'nature | plain' },
      'id',
      'desc',
    );
    expect(orSpaced.items.map((m) => m.id)).toEqual([3, 2]);

    // Combined: (odyssey|ocean) AND space AND NOT classic -> id 2
    const combined = filterAndSortMovies(
      SAMPLE_MOVIES,
      { ...INITIAL_FILTER_STATE, q: 'odyssey|ocean space -classic' },
      'id',
      'desc',
    );
    expect(combined.items.map((m) => m.id)).toEqual([2]);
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
        maxFavoriteLevel: '5',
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
        { ...INITIAL_FILTER_STATE, minFavoriteLevel: '5', maxFavoriteLevel: '2' },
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

  it('filters by mosaicPathFilter using path containing モザイク破壊', () => {
    const moviesWithPath: Movie[] = [
      { ...SAMPLE_MOVIES[0], path: '\\\\192.168.1.50\\Vol2\\モザイク破壊版\\demo1.mp4' },
      { ...SAMPLE_MOVIES[1], path: '\\\\192.168.1.50\\Vol2\\モザイク破壊\\demo2.mp4' },
      { ...SAMPLE_MOVIES[2], path: '\\\\192.168.1.50\\Vol2\\normal\\demo3.mp4' },
      { ...SAMPLE_MOVIES[2], id: 4, uid: 'u-4', path: null },
    ];

    expect(
      filterAndSortMovies(
        moviesWithPath,
        { ...INITIAL_FILTER_STATE, mosaicPathFilter: 'all' },
        'id',
        'asc',
      ).items.map((m) => m.id),
    ).toEqual([1, 2, 3, 4]);

    expect(
      filterAndSortMovies(
        moviesWithPath,
        { ...INITIAL_FILTER_STATE, mosaicPathFilter: 'only' },
        'id',
        'asc',
      ).items.map((m) => m.id),
    ).toEqual([1, 2]);

    expect(
      filterAndSortMovies(
        moviesWithPath,
        { ...INITIAL_FILTER_STATE, mosaicPathFilter: 'exclude' },
        'id',
        'asc',
      ).items.map((m) => m.id),
    ).toEqual([3, 4]);
  });

  it('sorts by accessCount and title', () => {
    const byAccess = filterAndSortMovies(SAMPLE_MOVIES, INITIAL_FILTER_STATE, 'accessCount', 'desc');
    expect(byAccess.items.map((m) => m.id)).toEqual([1, 2, 3]);

    const byTitle = filterAndSortMovies(SAMPLE_MOVIES, INITIAL_FILTER_STATE, 'title', 'asc');
    expect(byTitle.items.map((m) => m.id)).toEqual([2, 3, 1]);
  });
});
