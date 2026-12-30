import { describe, expect, it } from 'vitest';
import {
  estimateGridCellStartTime,
  findClosestGridCellIndex,
  formatScenarioTime,
  parseScenarioTime,
} from './vlcScenario';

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
    // 3100s / 31 = 100s per step -> cell 0 = 100s, cell 29 = 3000s
    expect(estimateGridCellStartTime(0, 3100)).toBe(100);
    expect(estimateGridCellStartTime(14, 3100)).toBe(1500);
    expect(estimateGridCellStartTime(29, 3100)).toBe(3000);
    expect(estimateGridCellStartTime(5, null)).toBe(0);

    expect(findClosestGridCellIndex(1500, 3100)).toBe(14);
    expect(findClosestGridCellIndex(100, 0)).toBeNull();
  });
});
