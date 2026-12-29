import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import type {
  FilterFormState,
  MosaicPathFilter,
  SearchPreset,
  SortDirection,
  SortField,
} from '../types/movie';
import { isAppleMobileDevice } from '../utils/format';

const INITIAL_PRESET_LIMIT = 14;

interface SearchFilterBarProps {
  filters: FilterFormState;
  presets: SearchPreset[];
  sortField: SortField;
  sortDirection: SortDirection;
  pageSize: number;
  onFiltersChange: (next: FilterFormState) => void;
  onClearQuery: () => void;
  onSortChange: (field: SortField, direction: SortDirection) => void;
  onPageSizeChange: (size: number) => void;
}

const SORT_OPTIONS: { label: string; field: SortField; direction: SortDirection }[] = [
  { label: 'アクセス数（多い順）', field: 'accessCount', direction: 'desc' },
  { label: 'お気に入り度（高い順）', field: 'favoriteLevel', direction: 'desc' },
  { label: '作成日（新しい順）', field: 'createdate', direction: 'desc' },
  { label: '作成日（古い順）', field: 'createdate', direction: 'asc' },
  { label: 'ID（新しい順）', field: 'id', direction: 'desc' },
  { label: 'ID（古い順）', field: 'id', direction: 'asc' },
  { label: 'タイトル（昇順）', field: 'title', direction: 'asc' },
  { label: '再生時間（長い順）', field: 'duration', direction: 'desc' },
];

export function SearchFilterBar({
  filters,
  presets,
  sortField,
  sortDirection,
  pageSize,
  onFiltersChange,
  onClearQuery,
  onSortChange,
  onPageSizeChange,
}: SearchFilterBarProps) {
  const [showAllPresets, setShowAllPresets] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const isAppleMobile = isAppleMobileDevice();

  const visiblePresets = showAllPresets ? presets : presets.slice(0, INITIAL_PRESET_LIMIT);
  const hasMorePresets = presets.length > INITIAL_PRESET_LIMIT;

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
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
        <select
          aria-label="モザイク破壊区分"
          value={filters.mosaicPathFilter}
          onChange={(e) => update('mosaicPathFilter', e.target.value as MosaicPathFilter)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none lg:w-44"
        >
          <option value="all">全部</option>
          <option value="only">モザイク破壊</option>
          <option value="exclude">モザイク破壊以外</option>
        </select>

        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            ref={searchInputRef}
            type="text"
            value={filters.q}
            onChange={(e) => update('q', e.target.value)}
            placeholder="タイトル・キーワードを即時検索（例: A B / A|B / -除外）"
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
            {isAppleMobile ? (
              <>
                <option value={24}>24 件 (4×6)</option>
                <option value={48}>48 件</option>
                <option value={96}>96 件</option>
              </>
            ) : (
              <>
                <option value={25}>25 件 (5×5)</option>
                <option value={50}>50 件</option>
                <option value={100}>100 件</option>
              </>
            )}
          </select>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500">
        <span>
          <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">スペース</code>{' '}
          /{' '}
          <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">&amp;</code>{' '}
          : AND検索
        </span>
        <span>
          <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">|</code> /{' '}
          <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">||</code>{' '}
          : OR検索（例: <span className="font-mono">A|B</span>）
        </span>
        <span>
          <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-slate-700">-語</code>{' '}
          : 除外（例: <span className="font-mono">-demo</span>）
        </span>
      </div>

      {presets.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
          {visiblePresets.map((preset) => {
            const normalizedValue = preset.value.trim();
            const isActive = filters.q.trim() === normalizedValue;
            return (
              <button
                key={`${preset.label}-${normalizedValue}`}
                type="button"
                onClick={() => update('q', isActive ? '' : normalizedValue)}
                title={normalizedValue}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  isActive
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 shadow-xs'
                    : 'border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50'
                }`}
              >
                {preset.label.trim()}
              </button>
            );
          })}

          {hasMorePresets && (
            <button
              type="button"
              onClick={() => setShowAllPresets((prev) => !prev)}
              className="ml-auto inline-flex items-center gap-0.5 rounded-full px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            >
              {showAllPresets ? (
                <>
                  閉じる
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  全表示 ({presets.length})
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      )}
    </form>
  );
}
