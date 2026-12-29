import {
  AlertTriangle,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { adminApi } from '../api/adminApi';
import { ApiError } from '../api/movieApi';
import type { ThumbnailFailure } from '../types/admin';
import { buildVlcLaunchUrl, canUseVlcPlayback, formatDuration } from '../utils/format';

interface ThumbnailFailurePanelProps {
  hasRunningJob: boolean;
  refreshSignal: number;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onMovieDeleted: () => void;
}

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

export function ThumbnailFailurePanel({
  hasRunningJob,
  refreshSignal,
  onNotify,
  onMovieDeleted,
}: ThumbnailFailurePanelProps) {
  const [items, setItems] = useState<ThumbnailFailure[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const loadFailures = useCallback(async () => {
    setLoading(true);
    try {
      const data = await adminApi.listThumbnailFailures();
      setItems(data);
      setSelectedIds(new Set());
    } catch (err) {
      onNotify(
        'error',
        err instanceof ApiError ? err.message : '失敗動画リストの取得に失敗しました。',
      );
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadFailures();
  }, [loadFailures, refreshSignal]);

  const toggleSelect = (movieId: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(movieId)) {
        next.delete(movieId);
      } else {
        next.add(movieId);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === items.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(items.map((item) => item.movieId)));
    }
  };

  const handleRemoveExclusion = async (item: ThumbnailFailure) => {
    setBusyKey(`unexclude-${item.uid}`);
    try {
      await adminApi.removeThumbnailFailure(item.uid);
      setItems((prev) => prev.filter((x) => x.uid !== item.uid));
      onNotify('success', `「${item.title}」を除外リストから解除しました（次回再試行対象）。`);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : '除外解除に失敗しました。');
    } finally {
      setBusyKey(null);
    }
  };

  const handleClearAll = async () => {
    if (items.length === 0) {
      return;
    }
    const ok = window.confirm(
      `サムネイル失敗・自動除外リスト（${items.length} 件）を全件クリアします。次回のサムネイル生成で再試行対象になります。よろしいですか？`,
    );
    if (!ok) {
      return;
    }
    setBusyKey('clear-all');
    try {
      const res = await adminApi.clearAllThumbnailFailures();
      setItems([]);
      setSelectedIds(new Set());
      onNotify('success', `除外リストを ${res.clearedCount} 件クリアしました。`);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : 'クリアに失敗しました。');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTrashSingle = async (item: ThumbnailFailure) => {
    const ok = window.confirm(
      `「${item.title}」を同じボリュームの _TRASH フォルダへ退避し、DB から削除します（あとから手動で復元可能）。実行しますか？`,
    );
    if (!ok) {
      return;
    }
    setBusyKey(`trash-${item.movieId}`);
    try {
      const res = await adminApi.trashDuplicateMovie({
        targetMovieId: item.movieId,
        mergeIntoMovieId: null,
      });
      setItems((prev) => prev.filter((x) => x.movieId !== item.movieId));
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(item.movieId);
        return next;
      });
      const msg =
        res.fileAction === 'MOVED_TO_TRASH'
          ? `「${item.title}」を _TRASH へ退避し DB から削除しました。`
          : `「${item.title}」を DB から削除しました（実ファイル未検出）。`;
      onNotify('success', msg);
      onMovieDeleted();
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : '退避・削除に失敗しました。');
    } finally {
      setBusyKey(null);
    }
  };

  const handleTrashSelected = async () => {
    const targets = items.filter((item) => selectedIds.has(item.movieId));
    if (targets.length === 0) {
      return;
    }
    const ok = window.confirm(
      `選択した ${targets.length} 件の失敗動画をそれぞれのボリュームの _TRASH フォルダへ退避し、DB から削除します。よろしいですか？`,
    );
    if (!ok) {
      return;
    }
    setBusyKey('trash-selected');
    let succeeded = 0;
    let failed = 0;
    const deletedIds = new Set<number>();

    for (const target of targets) {
      try {
        await adminApi.trashDuplicateMovie({
          targetMovieId: target.movieId,
          mergeIntoMovieId: null,
        });
        succeeded += 1;
        deletedIds.add(target.movieId);
      } catch {
        failed += 1;
      }
    }

    setItems((prev) => prev.filter((x) => !deletedIds.has(x.movieId)));
    setSelectedIds(new Set());
    setBusyKey(null);

    if (succeeded > 0) {
      onMovieDeleted();
    }
    if (failed === 0) {
      onNotify('success', `${succeeded} 件を _TRASH へ退避し DB から削除しました。`);
    } else {
      onNotify('error', `${succeeded} 件退避完了 / ${failed} 件失敗しました（権限または状態を確認してください）。`);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            サムネイル生成失敗・自動除外リスト
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
              {items.length} 件
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            フレーム抽出に失敗した動画は自動記録され、次回以降のサムネイル生成（未生成・通常モード）から自動除外されます。
            {canUseVlcPlayback()
              ? 'VLC で再生確認し、壊れている動画はここから '
              : '不要な動画や壊れている動画はここから '}
            <code>_TRASH</code> へ退避・削除できます。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loading || busyKey !== null}
            onClick={() => void loadFailures()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            再読込
          </button>

          {selectedIds.size > 0 && (
            <button
              type="button"
              disabled={hasRunningJob || busyKey !== null}
              onClick={() => void handleTrashSelected()}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {busyKey === 'trash-selected' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              選択した {selectedIds.size} 件を一括 _TRASH 退避
            </button>
          )}

          {items.length > 0 && (
            <button
              type="button"
              disabled={hasRunningJob || busyKey !== null}
              onClick={() => void handleClearAll()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              除外を全解除
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          読み込み中...
        </div>
      ) : items.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">
          現在、サムネイル生成失敗として自動除外されている動画はありません。
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={selectedIds.size === items.length && items.length > 0}
              onChange={toggleSelectAll}
              className="rounded border-slate-300"
            />
            すべて選択（{selectedIds.size} / {items.length} 件）
          </label>

          <div className="max-h-[420px] divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
            {items.map((item) => {
              const isSelected = selectedIds.has(item.movieId);
              return (
                <div
                  key={item.uid}
                  className={`flex flex-col gap-2 p-3 lg:flex-row lg:items-center lg:justify-between ${
                    isSelected ? 'bg-rose-50/40' : 'bg-white'
                  }`}
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(item.movieId)}
                      className="mt-1 rounded border-slate-300"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.extension && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white uppercase">
                            .{item.extension}
                          </span>
                        )}
                        <span className="text-xs font-bold text-slate-900">{item.title}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800">
                          {item.reason}（{item.failCount}回）
                        </span>
                        <span>時間: {formatDuration(item.duration)}</span>
                        <span>容量: {formatFileSize(item.fileSizeBytes)}</span>
                        <span>閲覧: {item.accessCount} 回</span>
                      </div>
                      {item.path && (
                        <div className="mt-1 truncate font-mono text-[10px] text-slate-500">
                          {item.path}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1.5 pl-6 lg:pl-0">
                    {canUseVlcPlayback() && item.path && (
                      <button
                        type="button"
                        onClick={() => {
                          if (item.path) {
                            window.location.href = buildVlcLaunchUrl(item.path);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        <Play className="h-3 w-3" />
                        VLC再生
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={hasRunningJob || busyKey !== null}
                      onClick={() => void handleRemoveExclusion(item)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      除外解除
                    </button>
                    <button
                      type="button"
                      disabled={hasRunningJob || busyKey !== null}
                      onClick={() => void handleTrashSingle(item)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                    >
                      {busyKey === `trash-${item.movieId}` ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                      _TRASH 退避
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
