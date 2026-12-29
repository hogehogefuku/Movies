export type UiThemeId = 'classic' | 'cinema' | 'cyber' | 'midnight' | 'cafe' | 'retro90s';
export type UiAnimationLevel = 'off' | 'subtle' | 'rich';

export interface UiThemePreviewPalette {
  pageBg: string;
  headerBg: string;
  headerText: string;
  surfaceBg: string;
  borderColor: string;
  accentBg: string;
  accentText: string;
  textColor: string;
  mutedColor: string;
  radiusClass: string;
  extraClass?: string;
}

export interface UiThemeDefinition {
  id: UiThemeId;
  name: string;
  englishName: string;
  badge: string;
  description: string;
  polarity: 'light' | 'dark';
  preview: UiThemePreviewPalette;
}

export interface UiAnimationOption {
  id: UiAnimationLevel;
  label: string;
  badge: string;
  description: string;
}

export interface UiAppearanceSettings {
  theme: UiThemeId;
  animation: UiAnimationLevel;
}

export const DEFAULT_UI_THEME: UiThemeId = 'classic';
export const DEFAULT_UI_ANIMATION: UiAnimationLevel = 'subtle';
export const UI_THEME_STORAGE_KEY = 'movies-manager:ui-theme';
export const UI_ANIMATION_STORAGE_KEY = 'movies-manager:ui-animation';

export const UI_ANIMATION_OPTIONS: readonly UiAnimationOption[] = [
  {
    id: 'off',
    label: 'OFF（なし）',
    badge: '省電力',
    description: 'すべてのアニメーション演出をオフにして、パッと静的に切り替えます。',
  },
  {
    id: 'subtle',
    label: 'さりげなく',
    badge: '標準',
    description:
      'ホバー時の3×10パラパラプレビュー、滑らかな画面・カードフェード、★クリック演出、控えめな背景演出。',
  },
  {
    id: 'rich',
    label: 'リッチ（全部入り）',
    badge: 'おすすめ',
    description:
      '3Dチルト＆ホログラム光沢、順番にふわっと登場、高速パラパラプレビュー、★星パーティクル、テーマ連動の動く背景フル演出！',
  },
] as const;

export const UI_THEMES: readonly UiThemeDefinition[] = [
  {
    id: 'classic',
    name: 'クラシック（元の見た目）',
    englishName: 'Classic Light',
    badge: 'デフォルト記憶',
    description:
      'これまでの白 × スレート × インディゴの標準デザイン。いつでもこの見た目に戻せます。',
    polarity: 'light',
    preview: {
      pageBg: '#f8fafc',
      headerBg: '#ffffff',
      headerText: '#0f172a',
      surfaceBg: '#ffffff',
      borderColor: '#e2e8f0',
      accentBg: '#4f46e5',
      accentText: '#ffffff',
      textColor: '#0f172a',
      mutedColor: '#64748b',
      radiusClass: 'rounded-lg',
    },
  },
  {
    id: 'cinema',
    name: 'シネマ・シアター',
    englishName: 'Cinema Theater',
    badge: 'ダーク',
    description:
      '映画館・配信サイト風の漆黒ダーク × クリムゾンレッド。サムネイルが一番映える王道スタイル。',
    polarity: 'dark',
    preview: {
      pageBg: '#09090b',
      headerBg: '#121216',
      headerText: '#fafafa',
      surfaceBg: '#18181d',
      borderColor: '#2e2e38',
      accentBg: '#e50914',
      accentText: '#ffffff',
      textColor: '#f4f4f5',
      mutedColor: '#a1a1aa',
      radiusClass: 'rounded-lg',
    },
  },
  {
    id: 'cyber',
    name: 'サイバー・ネオン',
    englishName: 'Cyber Neon',
    badge: 'ネオン',
    description:
      '近未来 SF 風のディープネイビー × 蛍光シアン＆マゼンタ発光枠。背景に淡いグリッド入り。',
    polarity: 'dark',
    preview: {
      pageBg: '#050816',
      headerBg: '#0a1026',
      headerText: '#ecfeff',
      surfaceBg: '#0d152e',
      borderColor: '#22d3ee',
      accentBg: '#06b6d4',
      accentText: '#04121d',
      textColor: '#e0f2fe',
      mutedColor: '#7dd3fc',
      radiusClass: 'rounded-md',
    },
  },
  {
    id: 'midnight',
    name: 'ミッドナイト・グラス',
    englishName: 'Midnight Glass',
    badge: 'すりガラス',
    description:
      '深い夜空グラデーションの上に半透明のすりガラスカードを浮かべたモダンダーク UI。',
    polarity: 'dark',
    preview: {
      pageBg: '#0f172a',
      headerBg: '#1e1b4b',
      headerText: '#f5f3ff',
      surfaceBg: '#1e293b',
      borderColor: '#6366f1',
      accentBg: '#8b5cf6',
      accentText: '#ffffff',
      textColor: '#f1f5f9',
      mutedColor: '#cbd5e1',
      radiusClass: 'rounded-xl',
    },
  },
  {
    id: 'cafe',
    name: 'カフェ＆レトロ紙面',
    englishName: 'Cafe Paper',
    badge: 'ウォーム',
    description:
      '温かみのあるクリーム紙色 × エスプレッソブラウン × テラコッタ差し色。見出しは雑誌風の明朝テイスト。',
    polarity: 'light',
    preview: {
      pageBg: '#f5efe4',
      headerBg: '#fdfaf3',
      headerText: '#2f241c',
      surfaceBg: '#fdfaf3',
      borderColor: '#d8cab4',
      accentBg: '#b45309',
      accentText: '#ffffff',
      textColor: '#2f241c',
      mutedColor: '#7d6854',
      radiusClass: 'rounded-lg',
    },
  },
  {
    id: 'retro90s',
    name: 'レトロ 90s（Win95 風）',
    englishName: 'Retro 90s OS',
    badge: 'お遊び枠',
    description:
      '懐かしのティール背景 × グレー立体ベベル枠 × 紺色タイトルバー × 角丸なしのクラシック OS 風。',
    polarity: 'light',
    preview: {
      pageBg: '#008080',
      headerBg: '#000080',
      headerText: '#ffffff',
      surfaceBg: '#c0c0c0',
      borderColor: '#404040',
      accentBg: '#000080',
      accentText: '#ffffff',
      textColor: '#000000',
      mutedColor: '#333333',
      radiusClass: 'rounded-none',
    },
  },
] as const;

const VALID_THEME_SET = new Set<string>(UI_THEMES.map((item) => item.id));
const VALID_ANIMATION_SET = new Set<string>(UI_ANIMATION_OPTIONS.map((item) => item.id));

export function isUiThemeId(value: unknown): value is UiThemeId {
  return typeof value === 'string' && VALID_THEME_SET.has(value);
}

export function isUiAnimationLevel(value: unknown): value is UiAnimationLevel {
  return typeof value === 'string' && VALID_ANIMATION_SET.has(value);
}

export function normalizeUiThemeId(value: unknown): UiThemeId {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (isUiThemeId(normalized)) {
      return normalized;
    }
  }
  return DEFAULT_UI_THEME;
}

export function normalizeUiAnimationLevel(value: unknown): UiAnimationLevel {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (isUiAnimationLevel(normalized)) {
      return normalized;
    }
  }
  return DEFAULT_UI_ANIMATION;
}

export function getUiThemeDefinition(themeId: UiThemeId): UiThemeDefinition {
  return UI_THEMES.find((item) => item.id === themeId) ?? UI_THEMES[0];
}

export function getUiAnimationOption(level: UiAnimationLevel): UiAnimationOption {
  return UI_ANIMATION_OPTIONS.find((item) => item.id === level) ?? UI_ANIMATION_OPTIONS[1];
}

export function applyUiTheme(themeId: UiThemeId): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.dataset.theme = themeId;
}

export function applyUiAnimation(level: UiAnimationLevel): void {
  if (typeof document === 'undefined') {
    return;
  }
  document.documentElement.dataset.anim = level;
}

export function readCachedUiTheme(): UiThemeId {
  if (typeof window === 'undefined') {
    return DEFAULT_UI_THEME;
  }
  try {
    return normalizeUiThemeId(window.localStorage.getItem(UI_THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_UI_THEME;
  }
}

export function writeCachedUiTheme(themeId: UiThemeId): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, themeId);
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function readCachedUiAnimation(): UiAnimationLevel {
  if (typeof window === 'undefined') {
    return DEFAULT_UI_ANIMATION;
  }
  try {
    return normalizeUiAnimationLevel(window.localStorage.getItem(UI_ANIMATION_STORAGE_KEY));
  } catch {
    return DEFAULT_UI_ANIMATION;
  }
}

export function writeCachedUiAnimation(level: UiAnimationLevel): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(UI_ANIMATION_STORAGE_KEY, level);
  } catch {
    // Ignore storage quota / private mode errors
  }
}
