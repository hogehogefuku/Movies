import { Check, ImageOff, Play, Plus, Star } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import type { Movie } from '../types/movie';
import type { UiAnimationLevel } from '../types/theme';
import {
  buildThumbnailUrl,
  canUseVlcPlayback,
  formatDuration,
  getAccessTier,
  isAppleMobileDevice,
  type AccessTier,
} from '../utils/format';

const GRID_COLS = 3;
const GRID_ROWS = 10;
const TOTAL_GRID_FRAMES = GRID_COLS * GRID_ROWS;

const CARD_TIER_CLASS: Record<AccessTier, string> = {
  gold: 'border-amber-400 bg-gradient-to-br from-yellow-100 via-amber-100 to-yellow-200/90 hover:border-amber-500',
  silver:
    'border-slate-400 bg-gradient-to-br from-slate-100 via-slate-200 to-slate-300/85 hover:border-slate-500',
  bronze:
    'border-orange-300 bg-gradient-to-br from-[#f8e4d4] via-[#f2d3ba] to-[#e6bc9c] hover:border-orange-400',
  none: 'border-slate-200 bg-white hover:border-slate-300',
};

interface MovieCardsProps {
  movies: Movie[];
  busyUid: string | null;
  animationLevel?: UiAnimationLevel;
  vlcGridMovieIds?: number[];
  onToggleVlcGridMovie?: (movie: Movie) => void;
  onSelectMovie: (movie: Movie) => void;
  onEditStats: (movie: Movie) => void;
  onPlayVideo: (movie: Movie) => void;
}

interface MovieCardItemProps {
  movie: Movie;
  index: number;
  isBusy: boolean;
  animationLevel: UiAnimationLevel;
  vlcGridSlotNumber: number | null;
  onToggleVlcGridMovie?: (movie: Movie) => void;
  onSelectMovie: (movie: Movie) => void;
  onEditStats: (movie: Movie) => void;
  onPlayVideo: (movie: Movie) => void;
}

function MovieCardItem({
  movie,
  index,
  isBusy,
  animationLevel,
  vlcGridSlotNumber,
  onToggleVlcGridMovie,
  onSelectMovie,
  onEditStats,
  onPlayVideo,
}: MovieCardItemProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [imgError, setImgError] = useState(false);
  const [gridCellAspect, setGridCellAspect] = useState<number | null>(null);
  const [hovered, setHovered] = useState(false);
  const [previewFrame, setPreviewFrame] = useState(0);

  const thumbnailUrl = buildThumbnailUrl(movie.uid);
  const starCount = 5;
  const tier = getAccessTier(movie.accessCount);
  const showVlc = canUseVlcPlayback();
  const canFlipPreview =
    hovered && !imgError && gridCellAspect !== null && animationLevel !== 'off';

  useEffect(() => {
    if (!canFlipPreview) {
      return;
    }
    const intervalMs = animationLevel === 'rich' ? 300 : 480;
    const timer = window.setInterval(() => {
      setPreviewFrame((prev) => (prev + 1) % TOTAL_GRID_FRAMES);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [canFlipPreview, animationLevel]);

  const handleMouseEnter = () => {
    setHovered(true);
    setPreviewFrame(0);
  };

  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (animationLevel !== 'rich') {
      return;
    }
    const el = cardRef.current;
    if (!el) {
      return;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return;
    }
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rotateY = (px - 0.5) * 12;
    const rotateX = (0.5 - py) * 10;
    el.dataset.tilting = 'true';
    el.style.setProperty('--tilt-rx', `${rotateX.toFixed(2)}deg`);
    el.style.setProperty('--tilt-ry', `${rotateY.toFixed(2)}deg`);
    el.style.setProperty('--glare-x', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--glare-y', `${(py * 100).toFixed(1)}%`);
  };

  const handleMouseLeave = () => {
    setHovered(false);
    setPreviewFrame(0);
    const el = cardRef.current;
    if (el) {
      delete el.dataset.tilting;
      el.style.removeProperty('--tilt-rx');
      el.style.removeProperty('--tilt-ry');
    }
  };

  const staggerDelay =
    animationLevel === 'rich' ? Math.min(index * 28, 420) : Math.min(index * 16, 200);
  const frameCol = previewFrame % GRID_COLS;
  const frameRow = Math.floor(previewFrame / GRID_COLS);

  return (
    <div
      ref={cardRef}
      onClick={() => onSelectMovie(movie)}
      onMouseEnter={handleMouseEnter}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      style={{ '--card-delay': `${staggerDelay}ms` } as CSSProperties}
      className={`anim-card-enter anim-tilt-card group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border shadow-xs transition hover:-translate-y-0.5 hover:shadow-md ${
        vlcGridSlotNumber !== null ? 'ring-2 ring-indigo-500 ring-offset-1' : ''
      } ${CARD_TIER_CLASS[tier]}`}
    >
      {/* Holographic Glare Overlay (rich mode 3D tilt) */}
      <div className="anim-tilt-glare" aria-hidden="true" />

      {/* Thumbnail crop preview + 3x10 Flipbook Hover Preview */}
      <div className="relative aspect-[6/7] w-full overflow-hidden bg-slate-900">
        {showVlc && onToggleVlcGridMovie && movie.path && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleVlcGridMovie(movie);
            }}
            title={
              vlcGridSlotNumber !== null
                ? `6画面トレイの #${vlcGridSlotNumber} から外す`
                : '画面下の 6画面 VLC トレイに追加'
            }
            className={`absolute top-2 right-2 z-20 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold shadow-sm backdrop-blur-xs transition ${
              vlcGridSlotNumber !== null
                ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                : 'bg-black/60 text-white/95 opacity-85 hover:bg-indigo-600 hover:opacity-100'
            }`}
          >
            {vlcGridSlotNumber !== null ? (
              <>
                <Check className="h-3 w-3" />#{vlcGridSlotNumber}
              </>
            ) : (
              <>
                <Plus className="h-3 w-3" />6
              </>
            )}
          </button>
        )}
        {imgError ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-slate-100 text-slate-400">
            <ImageOff className="h-7 w-7" />
            <span className="text-[10px]">No Thumbnail</span>
          </div>
        ) : (
          <>
            <img
              src={thumbnailUrl}
              alt={movie.title}
              loading="lazy"
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0 && img.naturalHeight / img.naturalWidth > 1.3) {
                  setGridCellAspect((img.naturalWidth * GRID_ROWS) / (img.naturalHeight * GRID_COLS));
                }
              }}
              onError={() => setImgError(true)}
              className={`h-full w-full object-cover object-center transition duration-300 ${
                canFlipPreview ? 'scale-110 opacity-35 blur-xs' : 'group-hover:scale-[1.03]'
              }`}
            />

            {canFlipPreview && gridCellAspect !== null && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-slate-950/55">
                <div
                  className="relative max-h-full w-full overflow-hidden shadow-lg"
                  style={{ aspectRatio: `${gridCellAspect}` }}
                >
                  <img
                    src={thumbnailUrl}
                    alt=""
                    aria-hidden="true"
                    className="block max-w-none select-none"
                    style={{
                      width: `${GRID_COLS * 100}%`,
                      height: `${GRID_ROWS * 100}%`,
                      transform: `translate3d(-${(frameCol * 100) / GRID_COLS}%, -${(frameRow * 100) / GRID_ROWS}%, 0)`,
                    }}
                  />
                </div>

                {/* Scene indicator & thin progress bar */}
                <span className="absolute top-2 left-2 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-white/95">
                  PREVIEW {previewFrame + 1}/{TOTAL_GRID_FRAMES}
                </span>
                <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                  <div
                    className="h-full bg-indigo-500 transition-[width] duration-150"
                    style={{ width: `${((previewFrame + 1) / TOTAL_GRID_FRAMES) * 100}%` }}
                  />
                </div>
              </div>
            )}
          </>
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

          {/* Circular Play Button (hidden on iPad / iPhone) */}
          {showVlc && (
            <button
              type="button"
              disabled={isBusy || !movie.path}
              onClick={(e) => {
                e.stopPropagation();
                onPlayVideo(movie);
              }}
              title={movie.path ? 'VLC で再生' : '動画パス未設定'}
              className="anim-play-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 border-slate-500 bg-white text-slate-600 transition hover:border-indigo-600 hover:bg-indigo-600 hover:text-white disabled:opacity-40"
            >
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function MovieCards({
  movies,
  busyUid,
  animationLevel = 'subtle',
  vlcGridMovieIds = [],
  onToggleVlcGridMovie,
  onSelectMovie,
  onEditStats,
  onPlayVideo,
}: MovieCardsProps) {
  const isAppleMobile = isAppleMobileDevice();
  return (
    <div
      className={`grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 ${
        isAppleMobile ? '' : 'lg:grid-cols-5'
      }`}
    >
      {movies.map((movie, idx) => {
        const slotIdx = vlcGridMovieIds.indexOf(movie.id);
        return (
          <MovieCardItem
            key={movie.id}
            movie={movie}
            index={idx}
            isBusy={busyUid === movie.uid}
            animationLevel={animationLevel}
            vlcGridSlotNumber={slotIdx >= 0 ? slotIdx + 1 : null}
            onToggleVlcGridMovie={onToggleVlcGridMovie}
            onSelectMovie={onSelectMovie}
            onEditStats={onEditStats}
            onPlayVideo={onPlayVideo}
          />
        );
      })}
    </div>
  );
}
