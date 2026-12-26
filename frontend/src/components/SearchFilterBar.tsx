import { ChevronDown, ChevronUp, RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import type { FilterFormState, SortDirection, SortField } from '../types/movie';

interface SearchFilterBarProps {
  filters: FilterFormState;
  sortField: SortField;
  sortDirection: SortDirection;
  pageSize: number;
  loading: boolean;
  onFiltersChange: (next: FilterFormState) => void;
  onClearQuery: () => void;
  onSubmit: () => void;
  onReset: () => void;
  onSortChange: (field: SortField, direction: SortDirection) => void;
  onPageSizeChange: (size: number) => void;
}

const SORT_OPTIONS: { label: string; field: SortField; direction: SortDirection }[] = [
  { label: 'ID（新しい順）', field: 'id', direction: 'desc' },
  { label: 'ID（古い順）', field: 'id', direction: 'asc' },
  { label: 'お気に入り度（高い順）', field: 'favoriteLevel', direction: 'desc' },
  { label: 'アクセス数（多い順）', field: 'accessCount', direction: 'desc' },
  { label: '作成日（新しい順）', field: 'createdate', direction: 'desc' },
  { label: '作成日（古い順）', field: 'createdate', direction: 'asc' },
  { label: 'タイトル（昇順）', field: 'title', direction: 'asc' },
  { label: '再生時間（長い順）', field: 'duration', direction: 'desc' },
];

export function SearchFilterBar({
  filters,
  sortField,
  sortDirection,
  pageSize,
  loading,
  onFiltersChange,
  onClearQuery,
  onSubmit,
  onReset,
  onSortChange,
  onPageSizeChange,
}: SearchFilterBarProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeAdvancedCount = [
    filters.hasStats,
    filters.uncensoredFlag,
    filters.mosaicRemovalFlag,
    filters.minFavoriteLevel,
    filters.maxFavoriteLevel,
    filters.minAccessCount,
    filters.minDuration,
    filters.maxDuration,
    filters.createdFrom,
    filters.createdTo,
  ].filter((v) => v !== '').length;

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };

  const update = <K extends keyof FilterFormState>(key: K, value: FilterFormState[K]) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  const currentSortValue = `${sortField},${sortDirection}`;

  return (
    <form
      onSubmit={handleFormSubmit}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
    >
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={filters.q}
            onChange={(e) => update('q', e.target.value)}
            placeholder="タイトルまたはキーワードで検索..."
            className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
          />
          <button
            type="button"
            aria-label="検索キーワードをクリア"
            title="検索キーワードをクリア"
            onClick={() => {
              onClearQuery();
              searchInputRef.current?.focus();
            }}
            className={`absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 transition ${
              filters.q.length > 0
                ? 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-800'
                : 'text-slate-300 hover:bg-slate-100 hover:text-slate-500'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="並び順"
            value={
              SORT_OPTIONS.some((o) => `${o.field},${o.direction}` === currentSortValue)
                ? currentSortValue
                : ''
            }
            onChange={(e) => {
              const [field, dir] = e.target.value.split(',') as [SortField, SortDirection];
              onSortChange(field, dir);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
          >
            {!SORT_OPTIONS.some((o) => `${o.field},${o.direction}` === currentSortValue) && (
              <option value="">
                カスタム ({sortField} {sortDirection})
              </option>
            )}
            {SORT_OPTIONS.map((opt) => (
              <option key={`${opt.field},${opt.direction}`} value={`${opt.field},${opt.direction}`}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="表示件数"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
          >
            <option value={20}>20 件</option>
            <option value={50}>50 件</option>
            <option value={100}>100 件</option>
          </select>

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-4 w-4" />
            詳細フィルタ
            {activeAdvancedCount > 0 && (
              <span className="rounded-full bg-indigo-600 px-1.5 py-0.5 text-xs font-semibold text-white">
                {activeAdvancedCount}
              </span>
            )}
            {showAdvanced ? (
              <ChevronUp className="h-4 w-4 text-slate-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-slate-400" />
            )}
          </button>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50"
          >
            <Search className="h-4 w-4" />
            検索
          </button>

          <button
            type="button"
            onClick={onReset}
            disabled={loading}
            title="検索条件をリセット"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50 disabled:opacity-50"
          >
            <RotateCcw className="h-4 w-4" />
            リセット
          </button>
        </div>
      </div>

      {showAdvanced && (
        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            統計情報 (`movie_stats`)
            <select
              value={filters.hasStats}
              onChange={(e) => update('hasStats', e.target.value as FilterFormState['hasStats'])}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900"
            >
              <option value="">すべて</option>
              <option value="true">統計ありのみ</option>
              <option value="false">統計なしのみ</option>
            </select>
          </label>

          <div className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            お気に入り度 (0〜10)
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                max={10}
                placeholder="最小"
                value={filters.minFavoriteLevel}
                onChange={(e) => update('minFavoriteLevel', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900"
              />
              <span className="text-slate-400">〜</span>
              <input
                type="number"
                min={0}
                max={10}
                placeholder="最大"
                value={filters.maxFavoriteLevel}
                onChange={(e) => update('maxFavoriteLevel', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900"
              />
            </div>
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            アクセス回数（最小）
            <input
              type="number"
              min={0}
              placeholder="0 以上"
              value={filters.minAccessCount}
              onChange={(e) => update('minAccessCount', e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900"
            />
          </label>

          <div className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            再生時間（秒）
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={0}
                placeholder="最小秒"
                value={filters.minDuration}
                onChange={(e) => update('minDuration', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900"
              />
              <span className="text-slate-400">〜</span>
              <input
                type="number"
                min={0}
                placeholder="最大秒"
                value={filters.maxDuration}
                onChange={(e) => update('maxDuration', e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900"
              />
            </div>
          </div>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            作成日（From）
            <input
              type="date"
              value={filters.createdFrom}
              onChange={(e) => update('createdFrom', e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            作成日（To）
            <input
              type="date"
              value={filters.createdTo}
              onChange={(e) => update('createdTo', e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Uncensored フラグ
            <select
              value={filters.uncensoredFlag}
              onChange={(e) =>
                update('uncensoredFlag', e.target.value as FilterFormState['uncensoredFlag'])
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900"
            >
              <option value="">すべて</option>
              <option value="1">あり (1)</option>
              <option value="0">なし (0)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Mosaic Removal フラグ
            <select
              value={filters.mosaicRemovalFlag}
              onChange={(e) =>
                update('mosaicRemovalFlag', e.target.value as FilterFormState['mosaicRemovalFlag'])
              }
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm font-normal text-slate-900"
            >
              <option value="">すべて</option>
              <option value="1">あり (1)</option>
              <option value="0">なし (0)</option>
            </select>
          </label>
        </div>
      )}
    </form>
  );
}
