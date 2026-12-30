export const THUMB_GRID_COLS = 3;
export const THUMB_GRID_ROWS = 10;
export const THUMB_GRID_TOTAL_CELLS = THUMB_GRID_COLS * THUMB_GRID_ROWS;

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
