import { Calendar, Clock, Pencil, Play, Star, Trash2 } from 'lucide-react';
import type { Movie } from '../types/movie';
import { formatDuration, splitKeywords } from '../utils/format';

interface MovieCardsProps {
  movies: Movie[];
  busyUid: string | null;
  onSelectMovie: (movie: Movie) => void;
  onEditStats: (movie: Movie) => void;
  onEditMovie: (movie: Movie) => void;
  onDeleteMovie: (movie: Movie) => void;
  onIncrementAccess: (movie: Movie) => void;
}

export function MovieCards({
  movies,
  busyUid,
  onSelectMovie,
  onEditStats,
  onEditMovie,
  onDeleteMovie,
  onIncrementAccess,
}: MovieCardsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {movies.map((movie) => {
        const tags = splitKeywords(movie.keywords);
        const isBusy = busyUid === movie.uid;
        return (
          <div
            key={movie.id}
            onClick={() => onSelectMovie(movie)}
            className="flex cursor-pointer flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-indigo-300 hover:shadow-md"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <span className="font-mono text-xs text-slate-400">#{movie.id}</span>
                <div className="flex items-center gap-1.5">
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
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditStats(movie);
                    }}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      movie.favoriteLevel > 0
                        ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                        : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    <Star
                      className={`h-3 w-3 ${
                        movie.favoriteLevel > 0 ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                      }`}
                    />
                    {movie.favoriteLevel}
                  </button>
                </div>
              </div>

              <h3 className="mt-2 line-clamp-2 text-sm font-semibold text-slate-900" title={movie.title}>
                {movie.title}
              </h3>
              <p className="mt-1 truncate font-mono text-[11px] text-slate-400" title={movie.uid}>
                UID: {movie.uid}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5 text-slate-400" />
                  {movie.createdate ?? '-'}
                </span>
                <span className="inline-flex items-center gap-1 font-mono">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  {formatDuration(movie.duration)}
                </span>
                <span className="inline-flex items-center gap-1 font-mono">
                  アクセス: <strong>{movie.accessCount}</strong>
                </span>
              </div>

              {tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1">
                  {tags.slice(0, 6).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div
              className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onIncrementAccess(movie)}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                アクセス +1
              </button>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onEditStats(movie)}
                  className="rounded-lg px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50"
                >
                  統計
                </button>
                <button
                  type="button"
                  onClick={() => onEditMovie(movie)}
                  className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100"
                  title="編集"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteMovie(movie)}
                  className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                  title="削除"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
