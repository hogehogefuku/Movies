import { ChevronLeft, ChevronRight } from 'lucide-react';
import { getVisiblePages } from '../utils/format';

interface PaginationProps {
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  loading: boolean;
  onPageChange: (nextPage: number) => void;
}

export function Pagination({
  page,
  size,
  totalElements,
  totalPages,
  loading,
  onPageChange,
}: PaginationProps) {
  if (totalElements === 0) {
    return null;
  }

  const start = page * size + 1;
  const end = Math.min(totalElements, (page + 1) * size);
  const visiblePages = getVisiblePages(page, totalPages);

  return (
    <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm sm:flex-row">
      <p className="text-xs text-slate-600">
        全 <strong className="font-semibold text-slate-900">{totalElements.toLocaleString()}</strong>{' '}
        件中 <strong className="font-semibold text-slate-900">{start.toLocaleString()}</strong> 〜{' '}
        <strong className="font-semibold text-slate-900">{end.toLocaleString()}</strong> 件を表示
      </p>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={loading || page <= 0}
          onClick={() => onPageChange(page - 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          前へ
        </button>

        {visiblePages.map((item, idx) =>
          item === 'ellipsis' ? (
            <span key={`e-${idx}`} className="px-2 text-xs text-slate-400">
              ...
            </span>
          ) : (
            <button
              key={item}
              type="button"
              disabled={loading}
              onClick={() => onPageChange(item)}
              className={`min-w-8 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                item === page
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item + 1}
            </button>
          ),
        )}

        <button
          type="button"
          disabled={loading || page >= totalPages - 1}
          onClick={() => onPageChange(page + 1)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          次へ
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
