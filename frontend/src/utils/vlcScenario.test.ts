import { describe, expect, it } from 'vitest';
import type { VlcScenario } from '../types/vlcScenario';
import {
  collectDistinctScenarioTags,
  estimateGridCellStartTime,
  filterAndSortScenarios,
  findClosestGridCellIndex,
  formatScenarioTime,
  parseScenarioTags,
  parseScenarioTime,
} from './vlcScenario';

function makeScenario(
  id: string,
  name: string,
  tags: string[] = [],
  pinned = false,
): VlcScenario {
  return {
    id,
    name,
    description: '',
    tags,
    pinned,
    slots: [{ movieId: 1, uid: 'u1', startTimeSeconds: 0 }],
  };
}

describe('vlcScenario helpers', () => {
  it('formats seconds as MM:SS or H:MM:SS', () => {
    expect(formatScenarioTime(0)).toBe('00:00');
    expect(formatScenarioTime(75)).toBe('01:15');
    expect(formatScenarioTime(3665)).toBe('1:01:05');
    expect(formatScenarioTime(-10)).toBe('00:00');
  });

  it('parses raw seconds, MM:SS, and H:MM:SS cleanly', () => {
    expect(parseScenarioTime('')).toBe(0);
    expect(parseScenarioTime('90')).toBe(90);
    expect(parseScenarioTime('12:30')).toBe(750);
    expect(parseScenarioTime('1:05:10')).toBe(3910);
    expect(parseScenarioTime('12:60')).toBeNull();
    expect(parseScenarioTime('abc')).toBeNull();
  });

  it('calculates exact 3x10 grid cell timestamps matching backend thumbnail generation', () => {
    expect(estimateGridCellStartTime(0, 3100)).toBe(100);
    expect(estimateGridCellStartTime(14, 3100)).toBe(1500);
    expect(estimateGridCellStartTime(29, 3100)).toBe(3000);
    expect(estimateGridCellStartTime(5, null)).toBe(0);

    expect(findClosestGridCellIndex(1500, 3100)).toBe(14);
    expect(findClosestGridCellIndex(100, 0)).toBeNull();
  });

  it('parses and aggregates scenario tags cleanly', () => {
    expect(parseScenarioTags(' 推し, 見比べ、推し　名作 ')).toEqual(['推し', '見比べ', '名作']);

    const list = [
      makeScenario('1', 'A', ['推し', '名作']),
      makeScenario('2', 'B', ['推し']),
      makeScenario('3', 'C', ['見比べ']),
    ];
    expect(collectDistinctScenarioTags(list)).toEqual([
      { tag: '推し', count: 2 },
      { tag: '見比べ', count: 1 },
      { tag: '名作', count: 1 },
    ]);
  });

  it('filters by tag and sorts with pinned always first', () => {
    const list = [
      makeScenario('1', 'Z シナリオ', ['推し'], false),
      makeScenario('2', 'A シナリオ', ['見比べ'], true),
      makeScenario('3', 'B シナリオ', ['推し'], false),
      makeScenario('4', 'M シナリオ', ['推し'], true),
    ];

    // Order mode: pinned first (2, 4), then unpinned in registered order (1, 3)
    expect(filterAndSortScenarios(list, { sortMode: 'order' }).map((s) => s.id)).toEqual([
      '2',
      '4',
      '1',
      '3',
    ]);

    // Name mode: pinned by name (2:A, 4:M), then unpinned by name (3:B, 1:Z)
    expect(filterAndSortScenarios(list, { sortMode: 'name' }).map((s) => s.id)).toEqual([
      '2',
      '4',
      '3',
      '1',
    ]);

    // Recent mode: pinned by recent (4 > 2), then unpinned by recent (3 > 1)
    expect(
      filterAndSortScenarios(list, {
        sortMode: 'recent',
        lastUsedMap: { '4': 500, '2': 100, '3': 300, '1': 50 },
      }).map((s) => s.id),
    ).toEqual(['4', '2', '3', '1']);

    // Tag filter + pinned first
    expect(
      filterAndSortScenarios(list, { selectedTag: '推し', sortMode: 'order' }).map((s) => s.id),
    ).toEqual(['4', '1', '3']);

    // Multi-word AND search across name, tag, and extra movie titles
    expect(
      filterAndSortScenarios(list, {
        query: '推し 特別',
        sortMode: 'order',
        getExtraSearchText: (s) => (s.id === '3' ? '特別ライブ映像' : ''),
      }).map((s) => s.id),
    ).toEqual(['3']);
  });
});
