import { ImageOff, Play, Star } from 'lucide-react';
import { useState } from 'react';
import type { Movie } from '../types/movie';
import {
  buildThumbnailUrl,
  formatDuration,
  getAccessTier,
  type AccessTier,
} from '../utils/format';

const CARD_TIER_CLASS: Record<AccessTier, string> = {
  gold: 'border-amber-400 bg-gradient-to-br from-yellow-100 via-amber-100 to-yellow-200/90 hover:border-amber-500',
  silver: 'border-slate-400 bg-gradient-to-br from-slate-100 via-slate-200 to-slate-300/85 hover:border-slate-500',
  bronze: 'border-orange-300 bg-gradient-to-br from-[#f8e4d4] via-[#f2d3ba] to-[#e6bc9c] hover:border-orange-400',
  none: 'border-slate-200 bg-white hover:border-slate-300',
};

interface MovieCardsProps {
  movies: Movie[];
  busyUid: string | null;
  onSelectMovie: (movie: Movie) => void;
  onEditStats: (movie: Movie) => void;
  onPlayVideo: (movie: Movie) => void;
}

interface MovieCardItemProps {
  movie: Movie;
  isBusy: boolean;
  onSelectMovie: (movie: Movie) => void;
  onEditStats: (movie: Movie) => void;
  onPlayVideo: (movie: Movie) => void;
}

function MovieCardItem({
  movie,
  isBusy,
  onSelectMovie,
  onEditStats,
  onPlayVideo,
}: MovieCardItemProps) {
  const [imgError, setImgError] = useState(false);
  const thumbnailUrl = buildThumbnailUrl(movie.uid);
  const starCount = 5;
  const tier = getAccessTier(movie.accessCount);

  return (
    <div
      onClick={() => onSelectMovie(movie)}
      className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl border shadow-xs transition hover:-translate-y-0.5 hover:shadow-md ${CARD_TIER_CLASS[tier]}`}
    >
      {/* Thumbnail crop preview */}
      <div className="relative aspect-[6/7] w-full overflow-hidden bg-slate-900">
        {imgError ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400">
            <ImageOff className="h-7 w-7" />
            <span className="text-[10px]">No Thumbnail</span>
          </div>
        ) : (
          <img
            src={thumbnailUrl}
            alt={movie.title}
            loading="lazy"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover object-center transition duration-300 group-hover:scale-[1.03]"
          />
        )}
      </div>

      {/* Card Footer */}
      <div className="flex flex-1 flex-col justify-between p-3">
        <h3
          className="line-clamp-2 min-h-[2.25rem] text-xs leading-snug font-semibold text-slate-900"
          title={movie.title}
        >
          {movie.title}
        </h3>

        <div className="mt-2.5 flex items-end justify-between gap-2">
          <div className="min-w-0 space-y-1">
            {/* Stars */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onEditStats(movie);
              }}
              title={`お気に入り度: ${movie.favoriteLevel}（クリックで編集）`}
              className="flex flex-wrap items-center gap-0.5 rounded py-0.5 hover:opacity-80"
            >
              {Array.from({ length: starCount }, (_, idx) => {
                const filled = idx + 1 <= movie.favoriteLevel;
                return (
                  <Star
                    key={idx}
                    className={`h-3.5 w-3.5 ${
                      filled
                        ? 'fill-amber-400 text-amber-500'
                        : tier === 'none'
                          ? 'text-slate-300'
                          : 'text-slate-400/80'
                    }`}
                  />
                );
              })}
            </button>

            {/* Access count & Duration */}
            <p className="truncate text-[11px] text-slate-500">
              閲覧数: <span className="font-medium text-slate-700">{movie.accessCount}</span>
              <span className="ml-2">
                時間: <span className="font-mono text-slate-700">{formatDuration(movie.duration)}</span>
              </span>
            </p>
          </div>

          {/* Circular Play Button */}
          <button
            type="button"
            disabled={isBusy || !movie.path}
            onClick={(e) => {
              e.stopPropagation();
              onPlayVideo(movie);
            }}
            title={movie.path ? 'VLC で再生' : '動画パス未設定'}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-slate-500 bg-white text-slate-600 transition hover:border-indigo-600 hover:bg-indigo-600 hover:text-white disabled:opacity-40"
          >
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function MovieCards({
  movies,
  busyUid,
  onSelectMovie,
  onEditStats,
  onPlayVideo,
}: MovieCardsProps) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
      {movies.map((movie) => (
        <MovieCardItem
          key={movie.id}
          movie={movie}
          isBusy={busyUid === movie.uid}
          onSelectMovie={onSelectMovie}
          onEditStats={onEditStats}
          onPlayVideo={onPlayVideo}
        />
      ))}
    </div>
  );
}
