import {
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  LayoutGrid,
  Loader2,
  Trash2,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Movie } from '../types/movie';
import { buildThumbnailUrl } from '../utils/format';
import { formatScenarioTime } from '../utils/vlcScenario';

export const MAX_VLC_GRID_SLOTS = 6;

export interface ResolvedVlcTraySlot {
  key: string;
  movie: Movie;
  startTimeSeconds: number | null;
}

interface VlcGridTrayProps {
  slots: ResolvedVlcTraySlot[];
  skipIntro: boolean;
  skipAccessCount?: boolean;
  onToggleSkipIntro: () => void;
  onSelectMovie: (movie: Movie) => void;
  onRemoveSlot: (slotIndex: number) => void;
  onMoveSlot: (fromIndex: number, toIndex: number) => void;
  onClearAll: () => void;
  onLaunchGrid: () => void;
  onCloseAllVlc: () => void;
  onSaveAsScenario?: (name: string) => Promise<boolean>;
}

function TraySlotThumbnail({ movie }: { movie: Movie }) {
  const [imgError, setImgError] = useState(false);

  if (imgError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-800 text-slate-400">
        <ImageOff className="h-4 w-4" />
      </div>
    );
  }

  return (
    <img
      src={buildThumbnailUrl(movie.uid)}
      alt={movie.title}
      onError={() => setImgError(true)}
      className="h-full w-full object-cover object-center"
    />
  );
}

export function VlcGridTray({
  slots,
  skipIntro,
  skipAccessCount = false,
  onToggleSkipIntro,
  onSelectMovie,
  onRemoveSlot,
  onMoveSlot,
  onClearAll,
  onLaunchGrid,
  onCloseAllVlc,
  onSaveAsScenario,
}: VlcGridTrayProps) {
  const [saveOpen, setSaveOpen] = useState(false);
  const [scenarioName, setScenarioName] = useState('');
  const [savingScenario, setSavingScenario] = useState(false);

  if (slots.length === 0) {
    return null;
  }

  const handleSaveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!onSaveAsScenario || savingScenario) {
      return;
    }
    const trimmed = scenarioName.trim();
    if (!trimmed) {
      return;
    }
    setSavingScenario(true);
    try {
      const ok = await onSaveAsScenario(trimmed);
      if (ok) {
        setScenarioName('');
        setSaveOpen(false);
      }
    } finally {
      setSavingScenario(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="6画面 VLC 選択トレイ"
      className="anim-view-enter fixed inset-x-0 bottom-0 z-40 border-t border-indigo-200 bg-white/95 shadow-[0_-8px_24px_rgba(15,23,42,0.12)] backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-[1440px] flex-col gap-2.5 px-4 py-2.5 sm:px-6 lg:flex-row lg:items-center lg:gap-4">
        {/* 6 Slots */}
        <div className="grid min-w-0 flex-1 grid-cols-3 gap-2 sm:grid-cols-6">
          {Array.from({ length: MAX_VLC_GRID_SLOTS }, (_, slotIdx) => {
            const slot = slots[slotIdx] ?? null;

            if (!slot) {
              return (
                <div
                  key={`empty-${slotIdx}`}
                  className="flex h-16 flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 px-2 text-center"
                >
                  <span className="text-[10px] font-semibold text-slate-400">
                    #{slotIdx + 1}
                    {slotIdx === 0 ? ' (音あり)' : ''}
                  </span>
                  <span className="text-[10px] text-slate-400">空き枠</span>
                </div>
              );
            }

            const { movie, startTimeSeconds } = slot;

            return (
              <div
                key={slot.key}
                role="button"
                tabIndex={0}
                onClick={() => onSelectMovie(movie)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectMovie(movie);
                  }
                }}
                title={`${movie.title}${startTimeSeconds !== null ? ` (${formatScenarioTime(startTimeSeconds)}〜)` : ''}（クリックで詳細画面を開く）`}
                className={`group relative flex h-16 cursor-pointer overflow-hidden rounded-lg border bg-white shadow-xs transition hover:border-indigo-500 hover:shadow-sm ${
                  slotIdx === 0 ? 'border-amber-400 ring-1 ring-amber-300/60' : 'border-indigo-300'
                }`}
              >
                <div className="relative h-full w-12 shrink-0 bg-slate-900">
                  <TraySlotThumbnail movie={movie} />
                  <span
                    className={`absolute top-0.5 left-0.5 inline-flex items-center gap-0.5 rounded px-1 py-0.2 font-mono text-[9px] font-bold text-white ${
                      slotIdx === 0 ? 'bg-amber-600/90' : 'bg-indigo-600/90'
                    }`}
                  >
                    #{slotIdx + 1}
                    {slotIdx === 0 && <Volume2 className="h-2.5 w-2.5" />}
                  </span>
                  {startTimeSeconds !== null && (
                    <span className="absolute right-0.5 bottom-0.5 rounded bg-black/80 px-1 font-mono text-[8px] font-semibold text-amber-300">
                      {formatScenarioTime(startTimeSeconds)}
                    </span>
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col justify-between p-1.5 pr-5">
                  <p className="line-clamp-2 text-[10px] leading-tight font-semibold text-slate-800 group-hover:text-indigo-700">
                    {movie.title}
                  </p>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      disabled={slotIdx === 0}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveSlot(slotIdx, slotIdx - 1);
                      }}
                      title="左の枠へ移動"
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25"
                    >
                      <ChevronLeft className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={slotIdx >= slots.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMoveSlot(slotIdx, slotIdx + 1);
                      }}
                      title="右の枠へ移動"
                      className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-25"
                    >
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveSlot(slotIdx);
                  }}
                  aria-label={`${movie.title} を6枠から外す`}
                  title="枠から外す"
                  className="absolute top-1 right-1 rounded bg-slate-100/90 p-0.5 text-slate-500 hover:bg-rose-100 hover:text-rose-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Action Controls */}
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 lg:w-64 lg:flex-col lg:items-stretch lg:gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onLaunchGrid}
              title={
                skipAccessCount
                  ? 'ランダム選出のため再生数カウントなしで 6 画面 VLC 起動'
                  : '選択した動画で 6 画面 VLC 起動（重複を除きアクセス回数 +1）'
              }
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              6画面 VLC 起動 ({slots.length}/{MAX_VLC_GRID_SLOTS})
            </button>
            <button
              type="button"
              onClick={onCloseAllVlc}
              title="起動中の VLC をすべて閉じる"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <XCircle className="h-3.5 w-3.5" />
              全終了
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px]">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-600 select-none">
              <input
                type="checkbox"
                checked={skipIntro}
                onChange={onToggleSkipIntro}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              冒頭スキップ (20%〜)
            </label>

            <div className="flex items-center gap-1">
              {onSaveAsScenario && (
                <button
                  type="button"
                  onClick={() => setSaveOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50"
                >
                  <BookmarkPlus className="h-3 w-3" />
                  シナリオ保存
                </button>
              )}
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3 w-3" />
                クリア
              </button>
            </div>
          </div>

          {saveOpen && onSaveAsScenario && (
            <form onSubmit={(e) => void handleSaveSubmit(e)} className="flex items-center gap-1">
              <input
                type="text"
                required
                maxLength={120}
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                placeholder="シナリオ名を入力..."
                className="min-w-0 flex-1 rounded-md border border-indigo-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingScenario || scenarioName.trim().length === 0}
                className="inline-flex items-center gap-0.5 rounded-md bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingScenario ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Check className="h-3 w-3" />
                )}
                保存
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
