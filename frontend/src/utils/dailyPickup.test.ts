import { describe, expect, it } from 'vitest';
import type { Movie } from '../types/movie';
import {
  DAILY_PICKUP_COUNT,
  formatDisplayDateKey,
  formatLocalDateKey,
  pickDailyMovies,
  pickRandomMovies,
} from './dailyPickup';

function makeMovie(id: number): Movie {
  return {
    id,
    uid: `uid-${String(id).padStart(4, '0')}`,
    title: `Movie ${id}`,
    path: `\\\\192.168.1.50\\Vol2\\m${id}.mp4`,
    createdate: '2026-01-01',
    uncensoredFlag: 0,
    mosaicRemovalFlag: 0,
    duration: 1200,
    hasStats: false,
    favoriteLevel: 0,
    accessCount: 0,
    keywords: null,
  };
}

describe('dailyPickup', () => {
  it('formats date keys cleanly', () => {
    const d = new Date(2026, 11, 30);
    expect(formatLocalDateKey(d)).toBe('2026-12-30');
    expect(formatDisplayDateKey('2026-12-30')).toBe('2026/12/30');
  });

  it('deterministically picks 24 unique movies per date regardless of input order', () => {
    const movies = Array.from({ length: 200 }, (_, i) => makeMovie(i + 1));
    const reversed = [...movies].reverse();

    const picksA = pickDailyMovies(movies, '2026-12-30');
    const picksB = pickDailyMovies(reversed, '2026-12-30');

    expect(picksA).toHaveLength(DAILY_PICKUP_COUNT);
    expect(new Set(picksA.map((m) => m.id)).size).toBe(DAILY_PICKUP_COUNT);
    expect(picksA.map((m) => m.id)).toEqual(picksB.map((m) => m.id));
  });

  it('changes selection across different dates and rerolls', () => {
    const movies = Array.from({ length: 200 }, (_, i) => makeMovie(i + 1));
    const day1 = pickDailyMovies(movies, '2026-12-30').map((m) => m.id);
    const day2 = pickDailyMovies(movies, '2026-12-31').map((m) => m.id);
    const rerolled = pickDailyMovies(movies, '2026-12-30', DAILY_PICKUP_COUNT, 1).map((m) => m.id);

    expect(day1).not.toEqual(day2);
    expect(day1).not.toEqual(rerolled);
  });

  it('handles small libraries and empty arrays safely', () => {
    expect(pickDailyMovies([], '2026-12-30')).toEqual([]);
    const small = [makeMovie(1), makeMovie(2), makeMovie(3)];
    const picks = pickDailyMovies(small, '2026-12-30');
    expect(picks).toHaveLength(3);
    expect(new Set(picks.map((m) => m.id))).toEqual(new Set([1, 2, 3]));
  });

  it('picks unique random movies up to requested count', () => {
    const movies = Array.from({ length: 20 }, (_, i) => makeMovie(i + 1));
    let step = 0;
    const fakeRng = () => {
      step += 1;
      return ((step * 37) % 100) / 100;
    };
    const picked = pickRandomMovies(movies, 6, fakeRng);
    expect(picked).toHaveLength(6);
    expect(new Set(picked.map((m) => m.id)).size).toBe(6);
    expect(pickRandomMovies([], 6)).toEqual([]);
  });
});
