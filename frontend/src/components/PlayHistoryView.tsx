import {
  AlertCircle,
  Clock,
  Film,
  History,
  ImageOff,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Movie } from '../types/movie';
import {
  PLAY_HISTORY_MAX,
  getPlayHistorySourceMeta,
  type MoviePlayHistoryItem,
  type PlayHistorySource,
} from '../types/playHistory';
import { buildThumbnailUrl, canUseVlcPlayback, formatDuration } from '../utils/format';

type SourceFilter = 'all' | 'vlc' | 'stream' | 'grid6' | 'scenario';

interface PlayHistoryViewProps {
  items: MoviePlayHistoryItem[];
  loading: boolean;
  error: string | null;
  allMoviesById: Map<number, Movie>;
  busyUid: string | null;
  vlcGridMovieIds: number[];
  onRefresh: () => void;
  onSelectMovie: (movieId: number) => void;
  onPlayVlc: (movie: Movie) => void;
  onToggleVlcGridMovie: (movie: Movie) => void;
  onDeleteEntry: (historyId: number) => void;
  onClearAll: () => void;
  onClose: () => void;
}

function formatPlayedAt(iso: string | null): string {
  if (!iso) {
    return '-';
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  const isSameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (isSameDay(date, now)) {
    return `今日 ${hhmm}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isSameDay(date, yesterday)) {
    return `昨日 ${hhmm}`;
  }
  const mmdd = `${pad(date.getMonth() + 1)}/${pad(date.getDate())}`;
  if (date.getFullYear() === now.getFullYear()) {
    return `${mmdd} ${hhmm}`;
  }
  return `${date.getFullYear()}/${mmdd} ${hhmm}`;
}

function matchesSourceFilter(source: PlayHistorySource, filter: SourceFilter): boolean {
  if (filter === 'all') {
    return true;
  }
  if (filter === 'grid6') {
    return source === 'vlc6' || source === 'grid' || source === 'random';
  }
  return source === filter;
}

function HistoryThumb({ uid, title }: { uid: string; title: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-900 text-slate-500">
        <ImageOff className="h-4 w-4" />
      </div>
    );
  }
  return (
    <img
      src={buildThumbnailUrl(uid)}
      alt={title}
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-full w-full object-cover object-center"
    />
  );
}

export function PlayHistoryView({
  items,
  loading,
  error,
  allMoviesById,
  busyUid,
  vlcGridMovieIds,
  onRefresh,
  onSelectMovie,
  onPlayVlc,
  onToggleVlcGridMovie,
  onDeleteEntry,
  onClearAll,
  onClose,
}: PlayHistoryViewProps) {
  const showVlc = canUseVlcPlayback();
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');

  const filteredItems = useMemo(() => {
    const tokens = query
      .trim()
      .toLowerCase()
      .split(/[\s\u3000]+/)
      .filter(Boolean);

    return items.filter((item) => {
      if (!matchesSourceFilter(item.source, sourceFilter)) {
        return false;
      }
      if (tokens.length > 0) {
        const hay = item.title.toLowerCase();
        if (!tokens.every((token) => hay.includes(token))) {
          return false;
        }
      }
      return true;
    });
  }, [items, query, sourceFilter]);

  const handleClearConfirm = () => {
    if (items.length === 0) {
      return;
    }
    const ok = window.confirm(
      `再生履歴 ${items.length} 件をすべて削除してもよろしいですか？（動画本体やアクセス回数は消えません）`,
    );
    if (ok) {
      onClearAll();
    }
  };

  return (
    <div className="anim-view-enter space-y-4">
      {/* Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/50 px-4 py-3.5 shadow-xs">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
            <History className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">再生履歴</h2>
              <span className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                {items.length} / {PLAY_HISTORY_MAX} 件
              </span>
            </div>
            <p className="text-xs text-slate-600">
              PC・iPad・iPhone 共通で直近 {PLAY_HISTORY_MAX}{' '}
              回分の再生履歴を時系列に記憶しています（動画クリックで詳細へ移動）。
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onRefresh}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            更新
          </button>
          {items.length > 0 && (
            <button
              type="button"
              disabled={loading}
              onClick={handleClearConfirm}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              全削除
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <X className="h-3.5 w-3.5" />
            通常一覧に戻る
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="履歴内のタイトルで検索..."
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-7 pl-8 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="検索をクリア"
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'すべて'],
                ['vlc', 'VLC'],
                ['stream', 'ストリーミング'],
                ['grid6', '6画面'],
                ['scenario', 'シナリオ'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setSourceFilter(value)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  sourceFilter === value
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-16 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          再生履歴を読み込み中...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center text-xs text-slate-500">
          <Film className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          <p className="font-semibold text-slate-700">再生履歴はまだありません</p>
          <p className="mt-1">
            動画を VLC 再生・ストリーミング再生・6画面再生・シナリオ再生すると自動でここに記録されます。
          </p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center text-xs text-slate-500">
          条件に一致する履歴が見つかりませんでした。
        </div>
      ) : (
        <div className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
          {filteredItems.map((item) => {
            const cachedMovie = allMoviesById.get(item.movieId);
            const meta = getPlayHistorySourceMeta(item.source);
            const slotIdx = vlcGridMovieIds.indexOf(item.movieId);
            const isInGrid = slotIdx >= 0;
            const isBusy = busyUid === item.uid;
            const favoriteLevel = cachedMovie?.favoriteLevel ?? item.favoriteLevel;
            const accessCount = cachedMovie?.accessCount ?? item.accessCount;

            return (
              <div
                key={item.historyId}
                className="flex items-center gap-3 px-3.5 py-2.5 transition hover:bg-slate-50/80 sm:px-4"
              >
                <button
                  type="button"
                  onClick={() => onSelectMovie(item.movieId)}
                  className="h-14 w-11 shrink-0 overflow-hidden rounded-md bg-slate-900 shadow-2xs"
                  title="詳細を開く"
                >
                  <HistoryThumb uid={item.uid} title={item.title} />
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                    <span className="inline-flex items-center gap-1 font-mono font-medium text-slate-600">
                      <Clock className="h-3 w-3 text-slate-400" />
                      {formatPlayedAt(item.playedAt)}
                    </span>
                    <span
                      className={`inline-flex items-center rounded border px-1.5 py-0.2 text-[10px] font-semibold ${meta.className}`}
                    >
                      {meta.label}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {formatDuration(item.duration)}
                    </span>
                    {favoriteLevel > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-600">
                        <Star className="h-3 w-3 fill-amber-400 text-amber-500" />
                        {favoriteLevel}
                      </span>
                    )}
                    <span className="text-[10px] text-slate-400">閲覧 {accessCount}回</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectMovie(item.movieId)}
                    className="mt-0.5 block w-full text-left text-xs font-bold text-slate-900 hover:text-indigo-700 sm:text-sm"
                  >
                    <span className="line-clamp-2 break-words">{item.title}</span>
                  </button>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {showVlc && cachedMovie?.path && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onPlayVlc(cachedMovie)}
                        title="VLC で再生"
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        <span className="hidden sm:inline">VLC</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleVlcGridMovie(cachedMovie)}
                        title={
                          isInGrid
                            ? `6枠トレイ #${slotIdx + 1} から外す`
                            : '6枠トレイへ追加'
                        }
                        className={`inline-flex items-center gap-0.5 rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                          isInGrid
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {isInGrid ? (
                          <span>#{slotIdx + 1}</span>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" />6
                          </>
                        )}
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(item.historyId)}
                    title="この履歴を 1 件削除"
                    aria-label={`${item.title} の履歴を削除`}
                    className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
