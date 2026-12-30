import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Pencil,
  Play,
  Plus,
  Star,
} from 'lucide-react';
import type { Movie, SortDirection, SortField } from '../types/movie';
import {
  canUseVlcPlayback,
  formatDuration,
  getAccessTier,
  splitKeywords,
  type AccessTier,
} from '../utils/format';

const ROW_TIER_CLASS: Record<AccessTier, string> = {
  gold: 'bg-[#fef0a8]/80 hover:bg-[#fde68a]/90',
  silver: 'bg-slate-200/80 hover:bg-slate-300/75',
  bronze: 'bg-[#f2d4bc]/80 hover:bg-[#eac1a1]/90',
  none: 'bg-white hover:bg-indigo-50/50',
};

interface MovieTableProps {
  movies: Movie[];
  sortField: SortField;
  sortDirection: SortDirection;
  busyUid: string | null;
  vlcGridMovieIds?: number[];
  onToggleVlcGridMovie?: (movie: Movie) => void;
  onHeaderSort: (field: SortField) => void;
  onSelectMovie: (movie: Movie) => void;
  onEditStats: (movie: Movie) => void;
  onEditMovie: (movie: Movie) => void;
  onPlayVideo: (movie: Movie) => void;
}

function SortIcon({
  field,
  activeField,
  direction,
}: {
  field: SortField;
  activeField: SortField;
  direction: SortDirection;
}) {
  if (field !== activeField) {
    return <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />;
  }
  return direction === 'asc' ? (
    <ArrowUp className="h-3.5 w-3.5 text-indigo-600" />
  ) : (
    <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
  );
}

export function MovieTable({
  movies,
  sortField,
  sortDirection,
  busyUid,
  vlcGridMovieIds = [],
  onToggleVlcGridMovie,
  onHeaderSort,
  onSelectMovie,
  onEditStats,
  onEditMovie,
  onPlayVideo,
}: MovieTableProps) {
  const showVlc = canUseVlcPlayback();
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-600 uppercase">
            <tr>
              <th className="w-20 px-4 py-3">
                <button
                  type="button"
                  onClick={() => onHeaderSort('id')}
                  className="inline-flex items-center gap-1 hover:text-indigo-600"
                >
                  ID
                  <SortIcon field="id" activeField={sortField} direction={sortDirection} />
                </button>
              </th>
              <th className="min-w-[280px] px-4 py-3">
                <button
                  type="button"
                  onClick={() => onHeaderSort('title')}
                  className="inline-flex items-center gap-1 hover:text-indigo-600"
                >
                  タイトル / キーワード
                  <SortIcon field="title" activeField={sortField} direction={sortDirection} />
                </button>
              </th>
              <th className="w-28 px-4 py-3">
                <button
                  type="button"
                  onClick={() => onHeaderSort('createdate')}
                  className="inline-flex items-center gap-1 hover:text-indigo-600"
                >
                  作成日
                  <SortIcon field="createdate" activeField={sortField} direction={sortDirection} />
                </button>
              </th>
              <th className="w-24 px-4 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onHeaderSort('duration')}
                  className="inline-flex items-center gap-1 hover:text-indigo-600"
                >
                  再生時間
                  <SortIcon field="duration" activeField={sortField} direction={sortDirection} />
                </button>
              </th>
              <th className="w-28 px-4 py-3 text-center">
                <button
                  type="button"
                  onClick={() => onHeaderSort('favoriteLevel')}
                  className="inline-flex items-center gap-1 hover:text-indigo-600"
                >
                  お気に入り
                  <SortIcon
                    field="favoriteLevel"
                    activeField={sortField}
                    direction={sortDirection}
                  />
                </button>
              </th>
              <th className="w-28 px-4 py-3 text-center">
                <button
                  type="button"
                  onClick={() => onHeaderSort('accessCount')}
                  className="inline-flex items-center gap-1 hover:text-indigo-600"
                >
                  アクセス
                  <SortIcon field="accessCount" activeField={sortField} direction={sortDirection} />
                </button>
              </th>
              <th className="w-28 px-4 py-3">フラグ</th>
              <th className="w-36 px-4 py-3 text-right">操作</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-200/70 bg-white">
            {movies.map((movie) => {
              const tags = splitKeywords(movie.keywords);
              const isBusy = busyUid === movie.uid;
              const tier = getAccessTier(movie.accessCount);
              return (
                <tr
                  key={movie.id}
                  onClick={() => onSelectMovie(movie)}
                  className={`cursor-pointer transition-colors ${ROW_TIER_CLASS[tier]}`}
                >
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{movie.id}</td>

                  <td className="px-4 py-3">
                    <div className="line-clamp-2 font-medium text-slate-900" title={movie.title}>
                      {movie.title}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span
                        className="font-mono text-[11px] text-slate-500"
                        title={movie.path ?? undefined}
                      >
                        {movie.uid}
                      </span>
                      {tags.slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className={`rounded-md px-1.5 py-0.5 text-[11px] text-slate-700 ${
                            tier === 'none' ? 'bg-slate-100' : 'bg-white/75'
                          }`}
                        >
                          #{tag}
                        </span>
                      ))}
                      {tags.length > 4 && (
                        <span className="text-[11px] text-slate-500">+{tags.length - 4}</span>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-600">
                    {movie.createdate ?? '-'}
                  </td>

                  <td className="px-4 py-3 text-right font-mono text-xs whitespace-nowrap text-slate-700">
                    {formatDuration(movie.duration)}
                  </td>

                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onEditStats(movie);
                      }}
                      title="お気に入り度・キーワードを編集"
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                        movie.favoriteLevel > 0
                          ? 'bg-amber-50/95 text-amber-700 ring-1 ring-amber-300/80 hover:bg-amber-100'
                          : tier === 'none'
                            ? 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                            : 'bg-white/75 text-slate-600 ring-1 ring-slate-300/70 hover:bg-white'
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          movie.favoriteLevel > 0 ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                        }`}
                      />
                      {movie.favoriteLevel}
                    </button>
                  </td>

                  <td className="px-4 py-3 text-center whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <span className="font-mono text-xs font-medium text-slate-700">
                        {movie.accessCount}
                      </span>
                      {showVlc && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy || !movie.path}
                            onClick={(e) => {
                              e.stopPropagation();
                              onPlayVideo(movie);
                            }}
                            title={movie.path ? 'VLC で再生' : '動画パス未設定'}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-slate-400 bg-white text-slate-600 transition hover:border-indigo-600 hover:bg-indigo-600 hover:text-white disabled:opacity-40"
                          >
                            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
                          </button>
                          {onToggleVlcGridMovie &&
                            movie.path &&
                            (() => {
                              const slotIdx = vlcGridMovieIds.indexOf(movie.id);
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleVlcGridMovie(movie);
                                  }}
                                  title={
                                    slotIdx >= 0
                                      ? `6画面トレイの #${slotIdx + 1} から外す`
                                      : '画面下の 6画面 VLC トレイに追加'
                                  }
                                  className={`inline-flex h-7 items-center gap-0.5 rounded-full border px-2 text-[10px] font-bold transition ${
                                    slotIdx >= 0
                                      ? 'border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700'
                                      : 'border-slate-300 bg-white text-slate-600 hover:border-indigo-400 hover:text-indigo-700'
                                  }`}
                                >
                                  {slotIdx >= 0 ? (
                                    <>
                                      <Check className="h-3 w-3" />#{slotIdx + 1}
                                    </>
                                  ) : (
                                    <>
                                      <Plus className="h-3 w-3" />6
                                    </>
                                  )}
                                </button>
                              );
                            })()}
                        </>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3 whitespace-nowrap">
                    <div className="flex flex-wrap gap-1">
                      {movie.uncensoredFlag === 1 && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                          UC
                        </span>
                      )}
                      {movie.mosaicRemovalFlag === 1 && (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700 ring-1 ring-sky-200">
                          MR
                        </span>
                      )}
                      {movie.uncensoredFlag !== 1 && movie.mosaicRemovalFlag !== 1 && (
                        <span className="text-xs text-slate-300">-</span>
                      )}
                    </div>
                  </td>

                  <td
                    className="px-4 py-3 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onEditStats(movie)}
                        title="統計（お気に入り・キーワード）編集"
                        className="rounded-lg p-1.5 text-amber-600 hover:bg-amber-50"
                      >
                        <Star className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditMovie(movie)}
                        title="動画情報を編集"
                        className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
