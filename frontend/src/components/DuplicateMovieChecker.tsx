import {
  ArchiveRestore,
  Check,
  Copy,
  Eye,
  FolderOpen,
  ImageOff,
  Loader2,
  Play,
  ScanSearch,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { adminApi } from '../api/adminApi';
import { ApiError } from '../api/movieApi';
import type {
  AdminJob,
  DuplicateGroup,
  DuplicateMovieItem,
  DuplicateScanMode,
  DuplicateScanRequest,
  DuplicateScanResult,
} from '../types/admin';
import { buildThumbnailUrl, buildVlcLaunchUrl, canUseVlcPlayback, formatDuration } from '../utils/format';

interface DuplicateMovieCheckerProps {
  isJobLocked: boolean;
  refreshSignal: number;
  onStartJob: (key: string, starter: () => Promise<AdminJob>) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onMovieDeleted: () => void;
}

const MODE_OPTIONS: { value: DuplicateScanMode; label: string; desc: string }[] = [
  {
    value: 'duration-thumbnail',
    label: '再生時間＋サムネイル類似（おすすめ）',
    desc: '再生時間が近い動画ペアをサムネイル画像比較で高精度に抽出',
  },
  {
    value: 'thumbnail-all',
    label: 'サムネイル全件類似',
    desc: '再生時間やファイル名が違っても 3×10 サムネイル全体で類似検出',
  },
  {
    value: 'code-title',
    label: '品番・タイトル一致',
    desc: '品番コード（例: BKD-213）や正規化タイトルの一致を高速検出',
  },
  {
    value: 'duration-only',
    label: '再生時間一致のみ',
    desc: 'サムネイル不要で再生時間が一致/近接する動画を高速抽出',
  },
];

function formatFileSize(bytes: number | null): string {
  if (bytes == null || bytes < 0) {
    return '-';
  }
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function extractFolderPath(fullPath: string): string {
  const lastSlash = Math.max(fullPath.lastIndexOf('\\'), fullPath.lastIndexOf('/'));
  return lastSlash > 0 ? fullPath.slice(0, lastSlash) : fullPath;
}

function extractVolumeLabel(fullPath: string | null): string | null {
  if (!fullPath) {
    return null;
  }
  const lower = fullPath.toLowerCase();
  if (lower.includes('\\vol1\\') || lower.includes('/vol1/')) {
    return 'Vol1';
  }
  if (lower.includes('\\vol2\\') || lower.includes('/vol2/')) {
    return 'Vol2';
  }
  return null;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function DuplicateMovieChecker({
  isJobLocked,
  refreshSignal,
  onStartJob,
  onNotify,
  onMovieDeleted,
}: DuplicateMovieCheckerProps) {
  const [mode, setMode] = useState<DuplicateScanMode>('duration-thumbnail');
  const [durationToleranceSec, setDurationToleranceSec] = useState<number>(3);
  const [minSimilarityPercent, setMinSimilarityPercent] = useState<number>(85);
  const [minDurationSec, setMinDurationSec] = useState<number>(60);
  const [excludeMosaicPairs, setExcludeMosaicPairs] = useState<boolean>(true);

  const [result, setResult] = useState<DuplicateScanResult | null>(null);
  const [loadingResult, setLoadingResult] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewMovie, setPreviewMovie] = useState<DuplicateMovieItem | null>(null);
  const [failedThumbUids, setFailedThumbUids] = useState<Record<string, boolean>>({});
  const [trashTarget, setTrashTarget] = useState<{
    movie: DuplicateMovieItem;
    siblings: DuplicateMovieItem[];
  } | null>(null);
  const [mergeIntoMovieId, setMergeIntoMovieId] = useState<string>('');
  const [trashing, setTrashing] = useState(false);

  const loadLatestResult = useCallback(async () => {
    setLoadingResult(true);
    try {
      const latest = await adminApi.getLatestDuplicateScan();
      setResult(latest);
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : '重複スキャン結果の取得に失敗しました。',
      );
    } finally {
      setLoadingResult(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadLatestResult();
  }, [loadLatestResult, refreshSignal]);

  const handleModeChange = (nextMode: DuplicateScanMode) => {
    setMode(nextMode);
    if (nextMode === 'thumbnail-all') {
      setMinSimilarityPercent(90);
    } else if (nextMode === 'duration-thumbnail') {
      setMinSimilarityPercent(85);
    }
  };

  const handleStartScan = () => {
    const payload: DuplicateScanRequest = {
      mode,
      durationToleranceSec,
      minSimilarityPercent,
      minDurationSec,
      excludeMosaicPairs,
      maxGroups: 200,
    };
    onStartJob('movies-duplicate-scan', () => adminApi.startDuplicateScan(payload));
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedKey(key);
      onNotify('success', `${label}をコピーしました。`);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } else {
      onNotify('error', 'クリップボードへのコピーに失敗しました。');
    }
  };

  const openTrashModal = (group: DuplicateGroup, movie: DuplicateMovieItem) => {
    const siblings = group.movies.filter((m) => m.id !== movie.id);
    setTrashTarget({ movie, siblings });
    setMergeIntoMovieId(siblings.length > 0 ? String(siblings[0].id) : '');
  };

  const handleConfirmTrash = async () => {
    if (!trashTarget) {
      return;
    }
    setTrashing(true);
    try {
      const mergeId = mergeIntoMovieId ? Number(mergeIntoMovieId) : null;
      const res = await adminApi.trashDuplicateMovie({
        targetMovieId: trashTarget.movie.id,
        mergeIntoMovieId: mergeId,
      });
      const fileMsg =
        res.fileAction === 'MOVED_TO_TRASH' ? '_TRASH へ退避完了' : '実ファイル未検出のため DB のみ削除';
      const mergeMsg = res.statsMerged ? '（統計引き継ぎ済み）' : '';
      onNotify('success', `${fileMsg}${mergeMsg}`);
      setTrashTarget(null);
      await loadLatestResult();
      onMovieDeleted();
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : '退避・削除に失敗しました。');
    } finally {
      setTrashing(false);
    }
  };

  const filteredGroups = useMemo(() => {
    if (!result) {
      return [];
    }
    const q = filterText.trim().toLowerCase();
    if (!q) {
      return result.groups;
    }
    return result.groups.filter(
      (g) =>
        g.reasonLabel.toLowerCase().includes(q) ||
        g.movies.some(
          (m) =>
            m.title.toLowerCase().includes(q) || (m.path && m.path.toLowerCase().includes(q)),
        ),
    );
  }, [result, filterText]);

  const usesDuration = mode === 'duration-thumbnail' || mode === 'duration-only';
  const usesThumbnail = mode === 'duration-thumbnail' || mode === 'thumbnail-all';

  return (
    <div className="space-y-4">
      {/* Scan configuration */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ScanSearch className="h-4 w-4 text-indigo-600" />
            重複動画ピックアップ（比較・_TRASH 退避）
          </div>
          <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
            復元可能：削除時は実ファイルをボリューム内の _TRASH へ安全退避
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {MODE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleModeChange(opt.value)}
              className={`rounded-xl border p-3 text-left transition ${
                mode === opt.value
                  ? 'border-indigo-600 bg-indigo-50/70 ring-1 ring-indigo-500/30'
                  : 'border-slate-200 bg-white hover:bg-slate-50'
              }`}
            >
              <div
                className={`text-xs font-bold ${
                  mode === opt.value ? 'text-indigo-800' : 'text-slate-800'
                }`}
              >
                {opt.label}
              </div>
              <div className="mt-1 text-[11px] leading-snug text-slate-500">{opt.desc}</div>
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-4 border-t border-slate-100 pt-4">
          {usesDuration && (
            <div>
              <label
                htmlFor="dup-tolerance"
                className="block text-xs font-semibold text-slate-700"
              >
                再生時間の許容誤差（±秒）
              </label>
              <select
                id="dup-tolerance"
                value={durationToleranceSec}
                onChange={(e) => setDurationToleranceSec(Number(e.target.value))}
                className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
              >
                <option value={0}>完全一致 (±0秒)</option>
                <option value={2}>±2 秒</option>
                <option value={3}>±3 秒（標準）</option>
                <option value={5}>±5 秒</option>
                <option value={10}>±10 秒</option>
                <option value={30}>±30 秒</option>
              </select>
            </div>
          )}

          {usesThumbnail && (
            <div>
              <label
                htmlFor="dup-similarity"
                className="block text-xs font-semibold text-slate-700"
              >
                サムネイル類似度しきい値: <span className="font-mono">{minSimilarityPercent}%</span>
              </label>
              <input
                id="dup-similarity"
                type="range"
                min={70}
                max={98}
                step={1}
                value={minSimilarityPercent}
                onChange={(e) => setMinSimilarityPercent(Number(e.target.value))}
                className="mt-2 w-44 accent-indigo-600"
              />
            </div>
          )}

          {usesDuration && (
            <div>
              <label htmlFor="dup-mindur" className="block text-xs font-semibold text-slate-700">
                最低再生時間（秒）
              </label>
              <input
                id="dup-mindur"
                type="number"
                min={0}
                max={3600}
                value={minDurationSec}
                onChange={(e) => setMinDurationSec(Math.max(0, Number(e.target.value) || 0))}
                className="mt-1 w-24 rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900"
              />
            </div>
          )}

          <label className="flex items-center gap-2 pb-1.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={excludeMosaicPairs}
              onChange={(e) => setExcludeMosaicPairs(e.target.checked)}
              className="rounded border-slate-300"
            />
            モザイク破壊版 vs 通常版のペアを除外
          </label>

          <button
            type="button"
            disabled={isJobLocked}
            onClick={handleStartScan}
            className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            <ScanSearch className="h-3.5 w-3.5" />
            重複スキャンを開始
          </button>
        </div>
      </div>

      {/* Results area */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">検出結果</h3>
            {result?.scannedAt ? (
              <p className="mt-0.5 text-[11px] text-slate-500">
                対象 {result.totalMoviesScanned.toLocaleString()} 本
                {result.hashedThumbnailCount > 0
                  ? ` / サムネイル解析 ${result.hashedThumbnailCount.toLocaleString()} 枚`
                  : ''}
                {' — '}
                <strong className="text-slate-800">
                  {result.totalGroupCount.toLocaleString()} グループ
                </strong>
                検出
                {result.totalGroupCount > result.returnedGroupCount
                  ? `（上位 ${result.returnedGroupCount} グループを表示）`
                  : ''}
              </p>
            ) : (
              <p className="mt-0.5 text-[11px] text-slate-500">
                上の条件を選んで「重複スキャンを開始」を押してください。
              </p>
            )}
          </div>

          {result && result.groups.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="結果内をタイトル・パスで絞り込み..."
                className="w-60 rounded-lg border border-slate-300 py-1.5 pr-3 pl-8 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}
        </div>

        {loadingResult ? (
          <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
            結果を読み込み中...
          </div>
        ) : !result?.scannedAt ? (
          <div className="py-12 text-center text-xs text-slate-500">
            まだスキャン結果がありません。
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            条件に一致する重複グループは見つかりませんでした。
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            {filteredGroups.map((group, groupIndex) => (
              <div
                key={group.groupKey}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-500">
                      #{groupIndex + 1}
                    </span>
                    <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800">
                      {group.reasonLabel}
                    </span>
                    <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      {group.movies.length} 本
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {group.movies.map((movie) => {
                    const vol = extractVolumeLabel(movie.path);
                    const fileCopyKey = `file-${movie.uid}`;
                    const folderCopyKey = `dir-${movie.uid}`;
                    const thumbFailed = failedThumbUids[movie.uid];
                    return (
                      <div
                        key={movie.uid}
                        className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs"
                      >
                        {/* Thumbnail preview */}
                        <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                          {!thumbFailed ? (
                            <img
                              src={buildThumbnailUrl(movie.uid)}
                              alt={movie.title}
                              loading="lazy"
                              onError={() =>
                                setFailedThumbUids((prev) => ({ ...prev, [movie.uid]: true }))
                              }
                              onClick={() => setPreviewMovie(movie)}
                              className="h-full w-full cursor-pointer object-cover object-top transition hover:scale-[1.02]"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-slate-500">
                              <ImageOff className="h-6 w-6" />
                              <span className="text-[11px]">サムネイルなし</span>
                            </div>
                          )}

                          <div className="pointer-events-none absolute top-2 left-2 flex flex-wrap gap-1">
                            {movie.extension && (
                              <span className="rounded bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white uppercase">
                                .{movie.extension}
                              </span>
                            )}
                            {vol && (
                              <span className="rounded bg-indigo-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                {vol}
                              </span>
                            )}
                            {movie.mosaicRemoval && (
                              <span className="rounded bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                モザイク破壊
                              </span>
                            )}
                          </div>

                          {!thumbFailed && (
                            <button
                              type="button"
                              onClick={() => setPreviewMovie(movie)}
                              title="サムネイル全体を拡大表示"
                              className="absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-md bg-slate-900/75 px-2 py-1 text-[10px] font-medium text-white hover:bg-slate-900"
                            >
                              <Eye className="h-3 w-3" />
                              全体を見る
                            </button>
                          )}
                        </div>

                        {/* Metadata */}
                        <div className="flex flex-1 flex-col p-3">
                          <div
                            className="line-clamp-2 text-xs font-bold text-slate-900"
                            title={movie.title}
                          >
                            {movie.title}
                          </div>

                          <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1 text-[11px] text-slate-600">
                            <div>
                              時間: <strong className="text-slate-900">{formatDuration(movie.duration)}</strong>
                            </div>
                            <div>
                              容量: <strong className="text-slate-900">{formatFileSize(movie.fileSizeBytes)}</strong>
                            </div>
                            <div>
                              閲覧: <strong className="text-slate-900">{movie.accessCount} 回</strong>
                            </div>
                            <div className="flex items-center gap-0.5">
                              評価:
                              <Star className="ml-0.5 h-3 w-3 fill-amber-400 text-amber-400" />
                              <strong className="text-slate-900">{movie.favoriteLevel}</strong>
                            </div>
                            <div className="col-span-2 text-[10px] text-slate-500">
                              ID: #{movie.id} / 作成日: {movie.createdate ?? '-'}
                            </div>
                          </div>

                          {movie.path && (
                            <div className="mt-2.5 space-y-1.5 border-t border-slate-100 pt-2">
                              <div
                                className="truncate rounded bg-slate-100 px-2 py-1 font-mono text-[10px] text-slate-700"
                                title={movie.path}
                              >
                                {movie.path}
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {canUseVlcPlayback() && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (movie.path) {
                                        window.location.href = buildVlcLaunchUrl(movie.path);
                                      }
                                    }}
                                    title="ローカル VLC で直接再生（確認用・閲覧数加算なし）"
                                    className="inline-flex items-center justify-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                                  >
                                    <Play className="h-3 w-3" />
                                    VLC再生
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(fileCopyKey, movie.path ?? '', 'ファイルパス')
                                  }
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  {copiedKey === fileCopyKey ? (
                                    <Check className="h-3 w-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                  パス
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopy(
                                      folderCopyKey,
                                      extractFolderPath(movie.path ?? ''),
                                      'フォルダパス',
                                    )
                                  }
                                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                                >
                                  {copiedKey === folderCopyKey ? (
                                    <Check className="h-3 w-3 text-emerald-600" />
                                  ) : (
                                    <FolderOpen className="h-3 w-3" />
                                  )}
                                  フォルダ
                                </button>
                              </div>
                            </div>
                          )}

                          <div className="mt-2 pt-1">
                            <button
                              type="button"
                              disabled={isJobLocked}
                              onClick={() => openTrashModal(group, movie)}
                              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              _TRASH へ退避して DB から削除
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Full 3x10 thumbnail preview modal */}
      {previewMovie && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4"
          onClick={() => setPreviewMovie(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-bold text-slate-900">
                  {previewMovie.title}
                </div>
                <div className="truncate font-mono text-[11px] text-slate-500">
                  {previewMovie.path ?? ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMovie(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="overflow-y-auto bg-slate-950 p-3">
              <img
                src={buildThumbnailUrl(previewMovie.uid)}
                alt={previewMovie.title}
                className="mx-auto w-full max-w-[960px] rounded"
              />
            </div>
          </div>
        </div>
      )}

      {/* Safe _TRASH confirmation modal with stats merge */}
      {trashTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4"
          onClick={() => {
            if (!trashing) {
              setTrashTarget(null);
            }
          }}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ArchiveRestore className="h-4 w-4 text-rose-600" />
                重複動画を _TRASH へ退避・削除
              </div>
              <button
                type="button"
                disabled={trashing}
                onClick={() => setTrashTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-3 space-y-3 text-xs">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="font-bold text-slate-900">{trashTarget.movie.title}</div>
                {trashTarget.movie.path && (
                  <div className="mt-1 break-all font-mono text-[10px] text-slate-600">
                    {trashTarget.movie.path}
                  </div>
                )}
                <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-slate-600">
                  <span>時間: {formatDuration(trashTarget.movie.duration)}</span>
                  <span>容量: {formatFileSize(trashTarget.movie.fileSizeBytes)}</span>
                  <span>閲覧: {trashTarget.movie.accessCount} 回</span>
                  <span>評価: ★{trashTarget.movie.favoriteLevel}</span>
                </div>
              </div>

              <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-[11px] leading-relaxed text-emerald-900">
                実ファイルは完全消去せず、同じボリュームの <code>_TRASH</code>{' '}
                フォルダへ移動します（あとから手動で復元可能）。同時に DB（<code>movieinfo</code>
                ・<code>movie_stats</code>）およびサムネイルを削除します。
              </div>

              {trashTarget.siblings.length > 0 && (
                <div>
                  <label
                    htmlFor="trash-merge-select"
                    className="block font-semibold text-slate-700"
                  >
                    閲覧数・お気に入り度・キーワードの引き継ぎ先
                  </label>
                  <select
                    id="trash-merge-select"
                    value={mergeIntoMovieId}
                    onChange={(e) => setMergeIntoMovieId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900"
                  >
                    {trashTarget.siblings.map((sib) => (
                      <option key={sib.id} value={String(sib.id)}>
                        #{sib.id} {sib.title} (閲覧 {sib.accessCount} / ★{sib.favoriteLevel})
                      </option>
                    ))}
                    <option value="">引き継がない</option>
                  </select>
                  {mergeIntoMovieId &&
                    (() => {
                      const targetSib = trashTarget.siblings.find(
                        (s) => String(s.id) === mergeIntoMovieId,
                      );
                      if (!targetSib) {
                        return null;
                      }
                      const nextAccess = targetSib.accessCount + trashTarget.movie.accessCount;
                      const nextFav = Math.max(
                        targetSib.favoriteLevel,
                        trashTarget.movie.favoriteLevel,
                      );
                      return (
                        <div className="mt-1.5 text-[11px] text-indigo-700">
                          引き継ぎ後プレビュー: 閲覧 {targetSib.accessCount} +{' '}
                          {trashTarget.movie.accessCount} → <strong>{nextAccess} 回</strong> / ★
                          <strong>{nextFav}</strong>
                        </div>
                      );
                    })()}
                </div>
              )}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                disabled={trashing}
                onClick={() => setTrashTarget(null)}
                className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                キャンセル
              </button>
              <button
                type="button"
                disabled={trashing}
                onClick={() => void handleConfirmTrash()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50"
              >
                {trashing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                _TRASH へ退避して削除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
