export type PlayHistorySource = 'vlc' | 'stream' | 'vlc6' | 'grid' | 'scenario' | 'random';

export interface MoviePlayHistoryItem {
  historyId: number;
  movieId: number;
  uid: string;
  title: string;
  path: string | null;
  duration: number | null;
  accessCount: number;
  favoriteLevel: number;
  source: PlayHistorySource;
  playedAt: string | null;
}

export const PLAY_HISTORY_MAX = 100;

export function getPlayHistorySourceMeta(source: PlayHistorySource): {
  label: string;
  className: string;
} {
  switch (source) {
    case 'stream':
      return {
        label: 'ストリーミング',
        className: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      };
    case 'vlc6':
      return {
        label: '6画面VLC',
        className: 'bg-violet-50 text-violet-700 border-violet-200',
      };
    case 'grid':
      return {
        label: '6枠トレイ',
        className: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      };
    case 'scenario':
      return {
        label: 'シナリオ',
        className: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'random':
      return {
        label: 'ランダム6枠',
        className: 'bg-sky-50 text-sky-700 border-sky-200',
      };
    case 'vlc':
    default:
      return {
        label: 'VLC',
        className: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}
