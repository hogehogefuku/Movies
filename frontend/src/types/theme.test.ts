import { describe, expect, it } from 'vitest';
import {
  DEFAULT_UI_ANIMATION,
  DEFAULT_UI_THEME,
  UI_ANIMATION_OPTIONS,
  UI_THEMES,
  getUiAnimationOption,
  getUiThemeDefinition,
  isUiAnimationLevel,
  isUiThemeId,
  normalizeUiAnimationLevel,
  normalizeUiThemeId,
} from './theme';

describe('theme utilities', () => {
  it('defines classic default plus 5 playful themes with unique ids', () => {
    expect(UI_THEMES).toHaveLength(6);
    expect(UI_THEMES[0].id).toBe(DEFAULT_UI_THEME);
    const ids = new Set(UI_THEMES.map((t) => t.id));
    expect(ids.size).toBe(6);
  });

  it('validates and normalizes theme ids with classic fallback', () => {
    expect(isUiThemeId('classic')).toBe(true);
    expect(isUiThemeId('cinema')).toBe(true);
    expect(isUiThemeId('retro90s')).toBe(true);
    expect(isUiThemeId('unknown')).toBe(false);
    expect(isUiThemeId(null)).toBe(false);

    expect(normalizeUiThemeId('  CYBER ')).toBe('cyber');
    expect(normalizeUiThemeId('invalid')).toBe('classic');
    expect(normalizeUiThemeId(undefined)).toBe('classic');
  });

  it('validates and normalizes animation levels with subtle fallback', () => {
    expect(UI_ANIMATION_OPTIONS).toHaveLength(3);
    expect(DEFAULT_UI_ANIMATION).toBe('subtle');
    expect(isUiAnimationLevel('off')).toBe(true);
    expect(isUiAnimationLevel('subtle')).toBe(true);
    expect(isUiAnimationLevel('rich')).toBe(true);
    expect(isUiAnimationLevel('turbo')).toBe(false);

    expect(normalizeUiAnimationLevel('  RICH ')).toBe('rich');
    expect(normalizeUiAnimationLevel('invalid')).toBe('subtle');
    expect(normalizeUiAnimationLevel(undefined)).toBe('subtle');
    expect(getUiAnimationOption('rich').label).toContain('リッチ');
  });

  it('returns matching theme metadata', () => {
    expect(getUiThemeDefinition('retro90s').name).toContain('レトロ 90s');
  });
});
