import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ImageOff,
  Pencil,
  Play,
  Star,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Movie, MovieStatsRequest } from '../types/movie';
import { buildThumbnailUrl, formatDuration } from '../utils/format';

interface MovieDetailViewProps {
  movie: Movie;
  busyUid: string | null;
  savingStats: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onBack: () => void;
  onPrev: () => void;
  onNext: () => void;
  onUpdateFavoriteInline: (movie: Movie, nextFavoriteLevel: number) => Promise<void>;
  onSaveStatsInline: (uid: string, payload: MovieStatsRequest) => Promise<void>;
  onPlayVideo: (movie: Movie, shouldIncrement: boolean) => Promise<void>;
  onEditMovie: (movie: Movie) => void;
  onDeleteMovie: (movie: Movie) => void;
}

function formatSlashDate(isoDate: string | null): string {
  if (!isoDate) {
    return '-';
  }
  return isoDate.replace(/-/g, '/');
}

export function MovieDetailView({
  movie,
  busyUid,
  savingStats,
  hasPrev,
  hasNext,
  onBack,
  onPrev,
  onNext,
  onUpdateFavoriteInline,
  onSaveStatsInline,
  onPlayVideo,
  onEditMovie,
  onDeleteMovie,
}: MovieDetailViewProps) {
  const [keywords, setKeywords] = useState<string>(movie.keywords ?? '');
  const [imageStatus, setImageStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [copiedPath, setCopiedPath] = useState(false);
  const countedInViewRef = useRef(false);

  const thumbnailUrl = buildThumbnailUrl(movie.uid);
  const isBusy = busyUid === movie.uid;
  const starCount = movie.favoriteLevel > 5 ? 10 : 5;

  // Reset local form/image/count state only when switching to another movie
  useEffect(() => {
    setKeywords(movie.keywords ?? '');
    setImageStatus('loading');
    setCopiedPath(false);
    countedInViewRef.current = false;
    window.scrollTo({ top: 0, behavior: 'instant' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movie.id, movie.uid]);

  const handlePlayClick = () => {
    const shouldIncrement = !countedInViewRef.current;
    if (shouldIncrement) {
      countedInViewRef.current = true;
    }
    void onPlayVideo(movie, shouldIncrement);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (isTyping) {
        return;
      }
      if (e.key === 'Escape') {
        onBack();
      } else if (e.key === 'ArrowLeft' && hasPrev) {
        onPrev();
      } else if (e.key === 'ArrowRight' && hasNext) {
        onNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasNext, hasPrev, onBack, onNext, onPrev]);

  const handleStarClick = (level: number) => {
    const nextLevel = movie.favoriteLevel === level ? 0 : level;
    void onUpdateFavoriteInline(movie, nextLevel);
  };

  const handleSubmitKeywords = async (e: FormEvent) => {
    e.preventDefault();
    await onSaveStatsInline(movie.uid, {
      favoriteLevel: movie.favoriteLevel,
      keywords: keywords.trim() === '' ? null : keywords.trim(),
    });
  };

  const handleCopyPath = async () => {
    if (!movie.path) {
      return;
    }
    try {
      await navigator.clipboard.writeText(movie.path);
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="space-y-4">
      {/* Title */}
      <h2 className="text-2xl font-bold tracking-tight text-slate-900 break-words">
        {movie.title}
      </h2>

      {/* Detail Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        {/* Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              title="一覧に戻る (Esc)"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={isBusy || !movie.path}
              onClick={handlePlayClick}
              title={movie.path ? 'VLC で再生（初回のみアクセス回数 +1）' : '動画パス未設定'}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-600 px-4 py-2 text-xs font-semibold tracking-wide text-white shadow-xs transition hover:bg-slate-700 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              PLAY VIDEO
            </button>

            <button
              type="button"
              onClick={onBack}
              className="rounded-md bg-slate-400 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-500"
            >
              戻る
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrev}
              title="前の動画 (←)"
              className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              前へ
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              title="次の動画 (→)"
              className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-35"
            >
              次へ
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onEditMovie(movie)}
              title="動画情報を編集"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
            >
              <Pencil className="h-3.5 w-3.5" />
              編集
            </button>
            <button
              type="button"
              onClick={() => onDeleteMovie(movie)}
              title="動画を削除"
              className="inline-flex items-center gap-1 rounded-md border border-rose-200 px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              削除
            </button>
          </div>
        </div>

        {/* Metadata Rows + Instant Favorite + Keywords Form */}
        <form onSubmit={handleSubmitKeywords} className="mt-6 space-y-2.5 text-sm">
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-baseline">
            <span className="text-xs font-medium text-slate-600">UID:</span>
            <span className="font-mono text-xs break-all text-slate-800">{movie.uid}</span>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-baseline">
            <span className="text-xs font-medium text-slate-600">path:</span>
            <div className="flex flex-wrap items-center gap-2">
              {movie.path ? (
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handlePlayClick}
                  title="クリックして VLC で再生（初回のみアクセス回数 +1）"
                  className="text-left text-xs break-all text-blue-700 underline decoration-blue-400/70 underline-offset-2 hover:text-blue-900 disabled:opacity-50"
                >
                  {movie.path}
                </button>
              ) : (
                <span className="text-xs text-slate-400">-</span>
              )}
              {copiedPath && (
                <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-medium text-emerald-700">
                  <Check className="h-3 w-3" />
                  コピー済み
                </span>
              )}
              {movie.path && !copiedPath && (
                <button
                  type="button"
                  onClick={() => void handleCopyPath()}
                  title="パスをクリップボードへコピー"
                  className="text-slate-400 hover:text-slate-600"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-baseline">
            <span className="text-xs font-medium text-slate-600">Duration:</span>
            <span className="font-mono text-xs text-slate-800">
              {formatDuration(movie.duration)}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-baseline">
            <span className="text-xs font-medium text-slate-600">createdate:</span>
            <span className="text-xs text-slate-800">{formatSlashDate(movie.createdate)}</span>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-baseline">
            <span className="text-xs font-medium text-slate-600">Access Count:</span>
            <span className="text-xs text-slate-800">{movie.accessCount} 回</span>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-center">
            <span className="text-xs font-medium text-slate-600">Favorite Level:</span>
            <div className="flex flex-wrap items-center gap-1">
              {Array.from({ length: starCount }, (_, idx) => {
                const level = idx + 1;
                const filled = level <= movie.favoriteLevel;
                return (
                  <button
                    key={level}
                    type="button"
                    disabled={savingStats}
                    onClick={() => handleStarClick(level)}
                    title={
                      movie.favoriteLevel === level
                        ? 'クリックで 0 に戻して即保存'
                        : `クリックでお気に入り度を ${level} に即保存`
                    }
                    className="rounded p-0.5 transition hover:scale-110 disabled:opacity-50"
                  >
                    <Star
                      className={`h-5 w-5 ${
                        filled
                          ? 'fill-amber-400 text-amber-500'
                          : 'text-slate-300 hover:text-amber-300'
                      }`}
                    />
                  </button>
                );
              })}
              <span className="ml-1 text-xs font-medium text-slate-600">
                ({movie.favoriteLevel})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-[130px_1fr] sm:items-center">
            <label htmlFor="detail-keywords" className="text-xs font-medium text-slate-600">
              Keywords:
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                id="detail-keywords"
                type="text"
                maxLength={2000}
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="半角スペース区切りで入力 (例: タグ1 タグ2)"
                className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:ring-2 focus:ring-slate-500/20 focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingStats}
                className="shrink-0 rounded-md bg-slate-600 px-5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-700 disabled:opacity-50"
              >
                {savingStats ? '更新中...' : '更新'}
              </button>
            </div>
          </div>
        </form>

        {/* Full-width Thumbnail Sheet below metadata */}
        <div className="mt-6">
          {imageStatus === 'loading' && (
            <div className="flex h-80 w-full animate-pulse items-center justify-center rounded-lg bg-slate-100 text-xs text-slate-400">
              サムネイル読み込み中...
            </div>
          )}

          {imageStatus === 'error' ? (
            <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center text-slate-500">
              <ImageOff className="h-9 w-9 text-slate-400" />
              <p className="text-sm font-medium text-slate-700">サムネイルを読み込めませんでした</p>
              <p className="max-w-full font-mono text-[11px] break-all text-slate-400">
                {thumbnailUrl}
              </p>
            </div>
          ) : (
            <a
              href={thumbnailUrl}
              target="_blank"
              rel="noreferrer"
              title="クリックで原寸画像を別タブ表示"
              className="block overflow-hidden rounded-lg border border-slate-200 bg-slate-950"
            >
              <img
                key={thumbnailUrl}
                src={thumbnailUrl}
                alt={movie.title}
                onLoad={() => setImageStatus('loaded')}
                onError={() => setImageStatus('error')}
                className={`h-auto w-full object-contain transition-opacity duration-200 ${
                  imageStatus === 'loaded' ? 'opacity-100' : 'hidden'
                }`}
              />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
