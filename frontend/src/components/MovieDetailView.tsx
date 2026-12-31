import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FastForward,
  ImageOff,
  LayoutGrid,
  Loader2,
  Pencil,
  Play,
  Plus,
  Rewind,
  Star,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { movieApi } from '../api/movieApi';
import type { Movie, MovieStatsRequest, MovieStreamInfo } from '../types/movie';
import type { PlayHistorySource } from '../types/playHistory';
import type { UiAnimationLevel } from '../types/theme';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  buildMovieHlsUrl,
  buildMovieStreamUrl,
  buildThumbnailUrl,
  buildVlcCloseAllUrl,
  buildVlcGridLaunchUrl,
  buildVlcSameMovieGridEntries,
  canUseVlcPlayback,
  formatDuration,
  isBrowserStreamablePath,
  isTranscodeStreamablePath,
} from '../utils/format';
import { HlsVideoPlayer } from './HlsVideoPlayer';
import { StarBurst } from './StarBurst';

interface MovieDetailViewProps {
  movie: Movie;
  busyUid: string | null;
  savingStats: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  animationLevel?: UiAnimationLevel;
  vlcGridSlotNumber?: number | null;
  onToggleVlcGridMovie?: (movie: Movie) => void;
  onBack: () => void;
  onPrev: () => void;
  onNext: () => void;
  onUpdateFavoriteInline: (movie: Movie, nextFavoriteLevel: number) => Promise<void>;
  onSaveStatsInline: (uid: string, payload: MovieStatsRequest) => Promise<void>;
  onPlayVlc: (movie: Movie, shouldIncrement: boolean) => Promise<void>;
  onRecordStreamAccess: (movie: Movie) => Promise<void>;
  onRecordPlayHistory: (uids: string[], source: PlayHistorySource) => void;
  onEditMovie: (movie: Movie) => void;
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
  animationLevel = 'subtle',
  vlcGridSlotNumber = null,
  onToggleVlcGridMovie,
  onBack,
  onPrev,
  onNext,
  onUpdateFavoriteInline,
  onSaveStatsInline,
  onPlayVlc,
  onRecordStreamAccess,
  onRecordPlayHistory,
  onEditMovie,
}: MovieDetailViewProps) {
  const [keywords, setKeywords] = useState<string>(movie.keywords ?? '');
  const [imageStatus, setImageStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [copiedPath, setCopiedPath] = useState(false);
  const [streamMode, setStreamMode] = useState<
    'closed' | 'checking' | 'direct' | 'hls-audio' | 'hls-full' | 'unsupported' | 'error'
  >('closed');
  const [streamInfo, setStreamInfo] = useState<MovieStreamInfo | null>(null);
  const [hlsStartSec, setHlsStartSec] = useState(0);
  const [hlsElapsedSec, setHlsElapsedSec] = useState(0);
  const [hlsLoading, setHlsLoading] = useState(false);
  const [draggingSeekSec, setDraggingSeekSec] = useState<number | null>(null);
  const [starBurst, setStarBurst] = useState<{ level: number; key: number }>({
    level: -1,
    key: 0,
  });
  const countedInViewRef = useRef(false);
  const requestSeqRef = useRef(0);

  const thumbnailUrl = buildThumbnailUrl(movie.uid);
  const streamUrl = buildMovieStreamUrl(movie.id);
  const showVlc = canUseVlcPlayback();
  const hlsModeKey: 'audio' | 'full' = streamMode === 'hls-audio' ? 'audio' : 'full';
  const hlsUrl = buildMovieHlsUrl(movie.id, hlsModeKey, hlsStartSec);
  const totalDurationSec = movie.duration && movie.duration > 0 ? movie.duration : 0;
  const currentHlsSec =
    draggingSeekSec !== null
      ? draggingSeekSec
      : totalDurationSec > 0
        ? Math.min(totalDurationSec, Math.floor(hlsStartSec + hlsElapsedSec))
        : Math.floor(hlsStartSec + hlsElapsedSec);
  const isBusy = busyUid === movie.uid;
  const starCount = 5;

  // Reset local form/image/stream/count state only when switching to another movie
  useEffect(() => {
    requestSeqRef.current += 1;
    setKeywords(movie.keywords ?? '');
    setImageStatus('loading');
    setCopiedPath(false);
    setStreamMode('closed');
    setStreamInfo(null);
    setHlsStartSec(0);
    setHlsElapsedSec(0);
    setHlsLoading(false);
    setDraggingSeekSec(null);
    countedInViewRef.current = false;
    window.scrollTo({ top: 0, behavior: 'instant' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movie.id, movie.uid]);

  const consumeOnceInView = (): boolean => {
    if (countedInViewRef.current) {
      return false;
    }
    countedInViewRef.current = true;
    return true;
  };

  const handleVlcLinkClick = () => {
    const shouldIncrement = consumeOnceInView();
    void onPlayVlc(movie, shouldIncrement);
  };

  const handleVlcGrid6Click = () => {
    if (!movie.path) {
      return;
    }
    const entries = buildVlcSameMovieGridEntries(movie.path, movie.duration);
    window.location.href = buildVlcGridLaunchUrl(entries);
    onRecordPlayHistory([movie.uid], 'vlc6');
    if (consumeOnceInView()) {
      void onRecordStreamAccess(movie);
    }
  };

  const handleVlcCloseAllClick = () => {
    window.location.href = buildVlcCloseAllUrl();
  };

  const startHlsAt = (mode: 'hls-audio' | 'hls-full', targetSeconds: number) => {
    const clamped =
      totalDurationSec > 0
        ? Math.max(0, Math.min(totalDurationSec - 1, Math.floor(targetSeconds)))
        : Math.max(0, Math.floor(targetSeconds));
    setDraggingSeekSec(null);
    if (streamMode === mode && hlsStartSec === clamped) {
      return;
    }
    setHlsStartSec(clamped);
    setHlsElapsedSec(0);
    setHlsLoading(true);
    setStreamMode(mode);
  };

  const handleStreamPlayClick = async () => {
    if (!movie.path) {
      return;
    }
    const seq = ++requestSeqRef.current;
    setStreamMode('checking');
    setStreamInfo(null);

    try {
      const info = await movieApi.getStreamInfo(movie.id);
      if (requestSeqRef.current !== seq) {
        return;
      }
      setStreamInfo(info);
      if (info.mode === 'direct') {
        setStreamMode('direct');
      } else if (info.mode === 'hls-audio-only') {
        startHlsAt('hls-audio', 0);
      } else if (info.mode === 'hls-transcode') {
        startHlsAt('hls-full', 0);
      } else {
        setStreamMode('unsupported');
        return;
      }
      onRecordPlayHistory([movie.uid], 'stream');
      if (consumeOnceInView()) {
        void onRecordStreamAccess(movie);
      }
    } catch {
      if (requestSeqRef.current !== seq) {
        return;
      }
      // Fallback by extension if stream-info check fails
      if (isBrowserStreamablePath(movie.path)) {
        setStreamMode('direct');
        onRecordPlayHistory([movie.uid], 'stream');
        if (consumeOnceInView()) {
          void onRecordStreamAccess(movie);
        }
      } else if (isTranscodeStreamablePath(movie.path)) {
        startHlsAt('hls-full', 0);
        onRecordPlayHistory([movie.uid], 'stream');
        if (consumeOnceInView()) {
          void onRecordStreamAccess(movie);
        }
      } else {
        setStreamMode('error');
      }
    }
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
        if (streamMode !== 'closed') {
          setStreamMode('closed');
        } else {
          onBack();
        }
      } else if (e.key === 'ArrowLeft' && hasPrev) {
        onPrev();
      } else if (e.key === 'ArrowRight' && hasNext) {
        onNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasNext, hasPrev, onBack, onNext, onPrev, streamMode]);

  const handleStarClick = (level: number) => {
    const nextLevel = movie.favoriteLevel === level ? 0 : level;
    if (nextLevel > 0) {
      setStarBurst((prev) => ({ level, key: prev.key + 1 }));
    }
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
    const ok = await copyTextToClipboard(movie.path);
    if (ok) {
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1800);
    }
  };

  return (
    <div className="anim-view-enter space-y-4">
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
              onClick={() => void handleStreamPlayClick()}
              title={
                movie.path
                  ? 'ブラウザ内でストリーミング再生（iPad / PC 対応・自動音声変換 / HLS）'
                  : '動画パス未設定'
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-600 px-4 py-2 text-xs font-semibold tracking-wide text-white shadow-xs transition hover:bg-slate-700 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              PLAY VIDEO
            </button>

            {showVlc && (
              <>
                <button
                  type="button"
                  disabled={isBusy || !movie.path}
                  onClick={handleVlcLinkClick}
                  title={
                    movie.path
                      ? 'ローカルの VLC で再生（初回のみアクセス回数 +1）'
                      : '動画パス未設定'
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-3.5 py-2 text-xs font-semibold text-indigo-700 shadow-xs transition hover:bg-indigo-100 disabled:opacity-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  VLC
                </button>
                <button
                  type="button"
                  disabled={isBusy || !movie.path}
                  onClick={handleVlcGrid6Click}
                  title={
                    movie.path
                      ? 'この動画を 7 分割した 2〜7 番目から VLC 6 画面（3×2並列・左上のみ音声ON）で同時再生'
                      : '動画パス未設定'
                  }
                  className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  6画面 VLC
                </button>
                {onToggleVlcGridMovie && (
                  <button
                    type="button"
                    disabled={!movie.path}
                    onClick={() => onToggleVlcGridMovie(movie)}
                    title={
                      vlcGridSlotNumber !== null
                        ? `6画面トレイの #${vlcGridSlotNumber} から外す`
                        : '別々の6本再生トレイに追加'
                    }
                    className={`inline-flex items-center gap-1 rounded-md border px-3 py-2 text-xs font-semibold transition disabled:opacity-50 ${
                      vlcGridSlotNumber !== null
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {vlcGridSlotNumber !== null ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        6枠選択中 (#{vlcGridSlotNumber})
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        6枠に追加
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleVlcCloseAllClick}
                  title="起動中の VLC ウィンドウをすべて一括終了"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  VLC 全終了
                </button>
              </>
            )}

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
                showVlc ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleVlcLinkClick}
                    title="クリックして VLC で再生（初回のみアクセス回数 +1）"
                    className="text-left text-xs break-all text-blue-700 underline decoration-blue-400/70 underline-offset-2 hover:text-blue-900 disabled:opacity-50"
                  >
                    {movie.path}
                  </button>
                ) : (
                  <span className="font-mono text-xs break-all text-slate-700">{movie.path}</span>
                )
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
                const isBursting = starBurst.level === level && starBurst.key > 0;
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
                    className="relative rounded p-0.5 transition hover:scale-110 disabled:opacity-50"
                  >
                    <Star
                      key={isBursting ? starBurst.key : 'idle'}
                      className={`h-5 w-5 ${isBursting ? 'anim-star-pop' : ''} ${
                        filled
                          ? 'fill-amber-400 text-amber-500'
                          : 'text-slate-300 hover:text-amber-300'
                      }`}
                    />
                    {isBursting && (
                      <StarBurst burstKey={starBurst.key} animationLevel={animationLevel} />
                    )}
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

        {/* Inline HTML5 Video Streaming Player */}
        {streamMode !== 'closed' && (
          <div className="mt-6 overflow-hidden rounded-xl border border-slate-800 bg-slate-950 shadow-md">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-2 text-xs text-slate-300">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {streamMode === 'hls-audio'
                    ? '音声変換 HLS 再生（映像無劣化・iPad 対応）'
                    : streamMode === 'hls-full'
                      ? 'HLS 変換ストリーミング（iPad / PC 対応）'
                      : streamMode === 'checking'
                        ? '再生方式を確認中...'
                        : 'ストリーミング再生'}
                </span>
                {(streamMode === 'hls-audio' || streamMode === 'hls-full') && hlsLoading && (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 text-[11px] text-amber-300">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    HLS 変換準備中...
                  </span>
                )}
                {streamInfo?.audioCodec && streamMode === 'hls-audio' && (
                  <span className="rounded bg-indigo-500/20 px-2 py-0.5 text-[11px] text-indigo-200">
                    音声: {streamInfo.audioCodec} → AAC
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {streamMode === 'direct' && (
                  <button
                    type="button"
                    onClick={() => startHlsAt('hls-audio', 0)}
                    title="iPad 等で音声が出ない場合、映像無劣化のまま音声だけ AAC に変換して再生します"
                    className="inline-flex items-center gap-1 rounded-md bg-amber-600/90 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-600"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    音声変換
                  </button>
                )}
                {showVlc && movie.path && (
                  <button
                    type="button"
                    onClick={handleVlcLinkClick}
                    className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    VLC で再生
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setStreamMode('closed')}
                  title="プレイヤーを閉じる"
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {streamMode === 'checking' && (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-300">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
                動画の音声・映像形式を自動確認しています...
              </div>
            )}

            {streamMode === 'direct' && (
              <video
                key={streamUrl}
                src={streamUrl}
                controls
                autoPlay
                playsInline
                onError={() => setStreamMode('error')}
                className="max-h-[75vh] w-full bg-black"
              />
            )}

            {(streamMode === 'hls-audio' || streamMode === 'hls-full') && (
              <div>
                <HlsVideoPlayer
                  key={hlsUrl}
                  src={hlsUrl}
                  onReady={() => setHlsLoading(false)}
                  onTimeUpdate={(sec) => setHlsElapsedSec(sec)}
                  onError={() => {
                    setHlsLoading(false);
                    setStreamMode('error');
                  }}
                />

                {(streamMode === 'hls-audio' || streamMode === 'hls-full') &&
                  totalDurationSec > 0 && (
                    <div className="space-y-2 border-t border-slate-800 bg-slate-900/90 px-4 py-3 text-xs text-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-slate-300">
                          ジャンプ開始位置:{' '}
                          <strong className="text-white">{formatDuration(currentHlsSec)}</strong> /{' '}
                          {formatDuration(totalDurationSec)}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startHlsAt(streamMode, currentHlsSec - 30)}
                            className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                          >
                            <Rewind className="h-3 w-3" />
                            -30秒
                          </button>
                          <button
                            type="button"
                            onClick={() => startHlsAt(streamMode, currentHlsSec + 30)}
                            className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                          >
                            +30秒
                            <FastForward className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startHlsAt(streamMode, currentHlsSec + 300)}
                            className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-slate-700"
                          >
                            +5分
                          </button>
                        </div>
                      </div>

                      <input
                        type="range"
                        min={0}
                        max={Math.max(1, totalDurationSec - 1)}
                        step={5}
                        value={Math.min(currentHlsSec, Math.max(1, totalDurationSec - 1))}
                        onChange={(e) => setDraggingSeekSec(Number(e.target.value))}
                        onPointerUp={(e) => startHlsAt(streamMode, Number(e.currentTarget.value))}
                        onKeyUp={(e) => startHlsAt(streamMode, Number(e.currentTarget.value))}
                        aria-label="HLS ジャンプシークバー"
                        className="h-1.5 w-full cursor-pointer accent-indigo-500"
                      />
                    </div>
                  )}
              </div>
            )}

            {streamMode === 'unsupported' && (
              <div className="flex flex-col items-center gap-3 px-6 py-10 text-center text-slate-300">
                <AlertTriangle className="h-8 w-8 text-amber-400" />
                <p className="text-sm font-medium text-white">
                  この動画形式はブラウザストリーミングに対応していません
                </p>
                {showVlc ? (
                  <>
                    <p className="text-xs text-slate-400">
                      ローカルの VLC で再生してください。
                    </p>
                    {movie.path && (
                      <button
                        type="button"
                        onClick={handleVlcLinkClick}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        VLC で再生する
                      </button>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-slate-400">
                    この端末のブラウザでは再生できない動画形式です。
                  </p>
                )}
              </div>
            )}

            {streamMode === 'error' && (
              <div className="flex flex-col items-center gap-3 px-6 py-10 text-center text-slate-300">
                <AlertTriangle className="h-8 w-8 text-rose-400" />
                <p className="text-sm font-medium text-white">
                  ストリーミング動画を読み込めませんでした
                </p>
                <p className="max-w-lg text-xs text-slate-400">
                  {showVlc
                    ? '共有フォルダ（Vol1 / Vol2）へのアクセスや FFmpeg の設定を確認するか、HLS 変換または VLC で再生してください。'
                    : '共有フォルダ（Vol1 / Vol2）へのアクセスや FFmpeg の設定を確認するか、HLS 変換で再試行してください。'}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
                  {movie.path && (
                    <button
                      type="button"
                      onClick={() => startHlsAt('hls-full', 0)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      HLS 変換で再試行
                    </button>
                  )}
                  {showVlc && movie.path && (
                    <button
                      type="button"
                      onClick={handleVlcLinkClick}
                      className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      VLC で再生する
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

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
