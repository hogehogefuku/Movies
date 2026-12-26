import { describe, expect, it } from 'vitest';
import {
  buildMovieSearchQuery,
  formatDuration,
  getVisiblePages,
  splitKeywords,
} from './format';

describe('formatDuration', () => {
  it('formats minutes and seconds cleanly', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(65)).toBe('01:05');
    expect(formatDuration(3661)).toBe('1:01:01');
  });

  it('returns hyphen for null or negative values', () => {
    expect(formatDuration(null)).toBe('-');
    expect(formatDuration(undefined)).toBe('-');
    expect(formatDuration(-5)).toBe('-');
  });
});

describe('splitKeywords', () => {
  it('splits comma, Japanese comma, and whitespace separated tags', () => {
    expect(splitKeywords('sci-fi, classic、名作  action')).toEqual([
      'sci-fi',
      'classic',
      '名作',
      'action',
    ]);
    expect(splitKeywords(null)).toEqual([]);
    expect(splitKeywords('   ')).toEqual([]);
  });
});

describe('buildMovieSearchQuery', () => {
  it('omits empty values and serializes populated parameters', () => {
    const qs = buildMovieSearchQuery({
      q: '  space  ',
      minFavoriteLevel: 3,
      hasStats: true,
      page: 0,
      size: 20,
      sort: 'favoriteLevel,desc',
    });
    expect(qs).toBe(
      'q=space&minFavoriteLevel=3&hasStats=true&page=0&size=20&sort=favoriteLevel%2Cdesc',
    );
  });
});

describe('getVisiblePages', () => {
  it('renders ellipsis for large page counts', () => {
    expect(getVisiblePages(0, 0)).toEqual([]);
    expect(getVisiblePages(0, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(getVisiblePages(5, 20)).toEqual([0, 'ellipsis', 4, 5, 6, 'ellipsis', 19]);
  });
});
