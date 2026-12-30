import type { Movie } from '../types/movie';

export const DAILY_PICKUP_COUNT = 24;

export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDisplayDateKey(dateKey: string): string {
  return dateKey.replace(/-/g, '/');
}

function hashSeed(input: string): number {
  // FNV-1a 32-bit hash
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pickDailyMovies(
  movies: readonly Movie[],
  dateKey: string,
  count: number = DAILY_PICKUP_COUNT,
  reroll = 0,
): Movie[] {
  if (movies.length === 0 || count <= 0) {
    return [];
  }

  // Sort stably by uid/id first so selection is identical across devices regardless of DB order
  const pool = [...movies].sort((a, b) => {
    const uidCmp = a.uid.localeCompare(b.uid);
    return uidCmp !== 0 ? uidCmp : a.id - b.id;
  });

  const target = Math.min(count, pool.length);
  const seedText = reroll > 0 ? `${dateKey}#${reroll}` : dateKey;
  const random = createMulberry32(hashSeed(seedText));

  // Partial Fisher-Yates shuffle
  for (let i = 0; i < target; i += 1) {
    const j = i + Math.floor(random() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  return pool.slice(0, target);
}

export function pickRandomMovies(
  movies: readonly Movie[],
  count = 6,
  rng: () => number = Math.random,
): Movie[] {
  if (movies.length === 0 || count <= 0) {
    return [];
  }
  const pool = [...movies];
  const target = Math.min(count, pool.length);
  for (let i = 0; i < target; i += 1) {
    const j = i + Math.floor(rng() * (pool.length - i));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool.slice(0, target);
}
