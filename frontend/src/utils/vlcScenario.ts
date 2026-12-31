import type { VlcScenario, VlcScenarioSortMode } from '../types/vlcScenario';

export const THUMB_GRID_COLS = 3;
export const THUMB_GRID_ROWS = 10;
export const THUMB_GRID_TOTAL_CELLS = THUMB_GRID_COLS * THUMB_GRID_ROWS;
export const SCENARIO_RECENT_STORAGE_KEY = 'movies-manager:vlc-scenario-recent';

export function formatScenarioTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(secs)}`;
  }
  return `${pad(minutes)}:${pad(secs)}`;
}

/**
 * Parses "SS", "MM:SS", or "H:MM:SS" into non-negative integer seconds.
 * Returns null if the input is invalid.
 */
export function parseScenarioTime(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return 0;
  }
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }
  const parts = trimmed.split(':');
  if (parts.length !== 2 && parts.length !== 3) {
    return null;
  }
  const nums = parts.map((p) => (p.trim() === '' || !/^\d+$/.test(p.trim()) ? NaN : Number(p.trim())));
  if (nums.some((n) => Number.isNaN(n))) {
    return null;
  }
  if (parts.length === 2) {
    const [m, s] = nums;
    if (s >= 60) {
      return null;
    }
    return m * 60 + s;
  }
  const [h, m, s] = nums;
  if (m >= 60 || s >= 60) {
    return null;
  }
  return h * 3600 + m * 60 + s;
}

/**
 * Matches AdminMovieMediaService.generateGridThumbnailWithReason:
 * cell i (0..29) corresponds to duration * (i + 1) / (30 + 1).
 */
export function estimateGridCellStartTime(
  cellIndex: number,
  durationSeconds: number | null | undefined,
  totalCells: number = THUMB_GRID_TOTAL_CELLS,
): number {
  if (durationSeconds == null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 0;
  }
  const clampedCell = Math.max(0, Math.min(totalCells - 1, Math.floor(cellIndex)));
  return Math.max(0, Math.floor((durationSeconds * (clampedCell + 1)) / (totalCells + 1)));
}

export function findClosestGridCellIndex(
  startTimeSeconds: number,
  durationSeconds: number | null | undefined,
  totalCells: number = THUMB_GRID_TOTAL_CELLS,
): number | null {
  if (durationSeconds == null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return null;
  }
  const rawIndex = Math.round((startTimeSeconds * (totalCells + 1)) / durationSeconds) - 1;
  return Math.max(0, Math.min(totalCells - 1, rawIndex));
}

export function parseScenarioTags(raw: string): string[] {
  if (!raw) {
    return [];
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (const token of raw.split(/[,、\s\u3000]+/)) {
    const trimmed = token.trim();
    if (!trimmed || trimmed.length > 30) {
      continue;
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
      if (result.length >= 10) {
        break;
      }
    }
  }
  return result;
}

export function normalizeScenario(raw: VlcScenario): VlcScenario {
  return {
    ...raw,
    description: raw.description ?? '',
    tags: Array.isArray(raw.tags) ? raw.tags.filter((t) => typeof t === 'string' && t.trim().length > 0) : [],
    pinned: Boolean(raw.pinned),
  };
}

export function collectDistinctScenarioTags(
  scenarios: readonly VlcScenario[],
): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const scenario of scenarios) {
    for (const tag of scenario.tags ?? []) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : a.tag.localeCompare(b.tag, 'ja')));
}

export function filterAndSortScenarios(
  scenarios: readonly VlcScenario[],
  options: {
    selectedTag?: string;
    query?: string;
    sortMode: VlcScenarioSortMode;
    lastUsedMap?: Record<string, number>;
    getExtraSearchText?: (scenario: VlcScenario) => string;
  },
): VlcScenario[] {
  const tagFilter = (options.selectedTag ?? '').trim();
  const tokens = (options.query ?? '')
    .trim()
    .toLowerCase()
    .split(/[\s\u3000]+/)
    .filter(Boolean);
  const lastUsed = options.lastUsedMap ?? {};

  const indexed = scenarios
    .map((scenario, originalIndex) => ({ scenario, originalIndex }))
    .filter(({ scenario }) => {
      if (tagFilter && !(scenario.tags ?? []).includes(tagFilter)) {
        return false;
      }
      if (tokens.length > 0) {
        const extra = options.getExtraSearchText ? options.getExtraSearchText(scenario) : '';
        const hay = [scenario.name, scenario.description ?? '', ...(scenario.tags ?? []), extra]
          .join(' ')
          .toLowerCase();
        if (!tokens.every((token) => hay.includes(token))) {
          return false;
        }
      }
      return true;
    });

  indexed.sort((a, b) => {
    // Pinned scenarios always appear first
    const pinDiff = Number(Boolean(b.scenario.pinned)) - Number(Boolean(a.scenario.pinned));
    if (pinDiff !== 0) {
      return pinDiff;
    }

    if (options.sortMode === 'name') {
      const cmp = a.scenario.name.localeCompare(b.scenario.name, 'ja', { numeric: true });
      return cmp !== 0 ? cmp : a.originalIndex - b.originalIndex;
    }
    if (options.sortMode === 'recent') {
      const timeA = lastUsed[a.scenario.id] ?? 0;
      const timeB = lastUsed[b.scenario.id] ?? 0;
      if (timeA !== timeB) {
        return timeB - timeA;
      }
      return a.originalIndex - b.originalIndex;
    }
    return a.originalIndex - b.originalIndex;
  });

  return indexed.map((entry) => entry.scenario);
}

export function readScenarioLastUsedMap(): Record<string, number> {
  if (typeof window === 'undefined') {
    return {};
  }
  try {
    const raw = window.localStorage.getItem(SCENARIO_RECENT_STORAGE_KEY);
    if (!raw) {
      return {};
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return {};
    }
    const result: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v)) {
        result[k] = v;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function recordScenarioUsed(
  prevMap: Record<string, number>,
  scenarioId: string,
  now: number = Date.now(),
): Record<string, number> {
  const next = { ...prevMap, [scenarioId]: now };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SCENARIO_RECENT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }
  return next;
}
