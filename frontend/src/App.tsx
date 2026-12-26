import {
  AlertCircle,
  CheckCircle2,
  Film,
  LayoutGrid,
  Loader2,
  Plus,
  Table as TableIcon,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, movieApi } from './api/movieApi';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { MovieCards } from './components/MovieCards';
import { MovieFormModal } from './components/MovieFormModal';
import { MovieStatsModal } from './components/MovieStatsModal';
import { MovieTable } from './components/MovieTable';
import { Pagination } from './components/Pagination';
import { SearchFilterBar } from './components/SearchFilterBar';
import {
  INITIAL_FILTER_STATE,
  type FilterFormState,
  type Movie,
  type MovieCreateRequest,
  type MovieSearchParams,
  type MovieStatsRequest,
  type MovieUpdateRequest,
  type PageResponse,
  type SortDirection,
  type SortField,
  type ValidationErrorDetail,
} from './types/movie';

type ViewMode = 'table' | 'card';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

function toSearchParams(
  filters: FilterFormState,
  page: number,
  size: number,
  sortField: SortField,
  sortDirection: SortDirection,
): MovieSearchParams {
  const parseOptionalInt = (v: string) => (v.trim() === '' ? undefined : Number(v));
  return {
    q: filters.q,
    hasStats: filters.hasStats === '' ? undefined : filters.hasStats === 'true',
    uncensoredFlag:
      filters.uncensoredFlag === '' ? undefined : Number(filters.uncensoredFlag),
    mosaicRemovalFlag:
      filters.mosaicRemovalFlag === '' ? undefined : Number(filters.mosaicRemovalFlag),
    minFavoriteLevel: parseOptionalInt(filters.minFavoriteLevel),
    maxFavoriteLevel: parseOptionalInt(filters.maxFavoriteLevel),
    minAccessCount: parseOptionalInt(filters.minAccessCount),
    minDuration: parseOptionalInt(filters.minDuration),
    maxDuration: parseOptionalInt(filters.maxDuration),
    createdFrom: filters.createdFrom || undefined,
    createdTo: filters.createdTo || undefined,
    page,
    size,
    sort: `${sortField},${sortDirection}`,
  };
}

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [draftFilters, setDraftFilters] = useState<FilterFormState>(INITIAL_FILTER_STATE);
  const [appliedFilters, setAppliedFilters] = useState<FilterFormState>(INITIAL_FILTER_STATE);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [sortField, setSortField] = useState<SortField>('id');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const [data, setData] = useState<PageResponse<Movie> | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Modals
  const [statsTarget, setStatsTarget] = useState<Movie | null>(null);
  const [formModalState, setFormModalState] = useState<{ open: boolean; movie: Movie | null }>({
    open: false,
    movie: null,
  });
  const [deleteTarget, setDeleteTarget] = useState<Movie | null>(null);
  const [modalSaving, setModalSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalFieldErrors, setModalFieldErrors] = useState<ValidationErrorDetail[]>([]);

  // Toast
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const fetchMovies = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const params = toSearchParams(appliedFilters, page, pageSize, sortField, sortDirection);
      const result = await movieApi.search(params);
      setData(result);
    } catch (err) {
      if (err instanceof ApiError) {
        setListError(`${err.message} (${err.code})`);
      } else {
        setListError('バックエンド API への接続に失敗しました。起動状態を確認してください。');
      }
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, page, pageSize, sortField, sortDirection]);

  useEffect(() => {
    void fetchMovies();
  }, [fetchMovies]);

  const handleSearchSubmit = () => {
    setPage(0);
    setAppliedFilters({ ...draftFilters });
  };

  const handleClearQuery = () => {
    setDraftFilters((prev) => ({ ...prev, q: '' }));
    if (appliedFilters.q !== '') {
      setPage(0);
      setAppliedFilters((prev) => ({ ...prev, q: '' }));
    }
  };

  const handleReset = () => {
    setDraftFilters(INITIAL_FILTER_STATE);
    setAppliedFilters(INITIAL_FILTER_STATE);
    setPage(0);
    setSortField('id');
    setSortDirection('desc');
  };

  const handleHeaderSort = (field: SortField) => {
    setPage(0);
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'title' ? 'asc' : 'desc');
    }
  };

  const handleSortChange = (field: SortField, direction: SortDirection) => {
    setPage(0);
    setSortField(field);
    setSortDirection(direction);
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPage(0);
    setPageSize(nextSize);
  };

  const updateMovieInList = (updated: Movie) => {
    setData((prev) =>
      prev
        ? {
            ...prev,
            content: prev.content.map((item) => (item.id === updated.id ? updated : item)),
          }
        : prev,
    );
  };

  const handleIncrementAccess = async (movie: Movie) => {
    setBusyUid(movie.uid);
    try {
      const updated = await movieApi.incrementAccess(movie.uid);
      updateMovieInList(updated);
      showToast('success', `アクセス回数を ${updated.accessCount} に更新しました。`);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'アクセス回数の更新に失敗しました。');
    } finally {
      setBusyUid(null);
    }
  };

  const handleSaveStats = async (uid: string, payload: MovieStatsRequest) => {
    setModalSaving(true);
    setModalError(null);
    try {
      const updated = await movieApi.upsertStats(uid, payload);
      updateMovieInList(updated);
      setStatsTarget(null);
      showToast('success', '統計情報を保存しました。');
    } catch (err) {
      setModalError(err instanceof ApiError ? err.message : '統計情報の保存に失敗しました。');
    } finally {
      setModalSaving(false);
    }
  };

  const handleCreateMovie = async (payload: MovieCreateRequest) => {
    setModalSaving(true);
    setModalError(null);
    setModalFieldErrors([]);
    try {
      await movieApi.create(payload);
      setFormModalState({ open: false, movie: null });
      showToast('success', '新規動画を登録しました。');
      await fetchMovies();
    } catch (err) {
      if (err instanceof ApiError) {
        setModalError(err.message);
        setModalFieldErrors(err.errors);
      } else {
        setModalError('動画の登録に失敗しました。');
      }
    } finally {
      setModalSaving(false);
    }
  };

  const handleUpdateMovie = async (id: number, payload: MovieUpdateRequest) => {
    setModalSaving(true);
    setModalError(null);
    setModalFieldErrors([]);
    try {
      const updated = await movieApi.update(id, payload);
      updateMovieInList(updated);
      setFormModalState({ open: false, movie: null });
      showToast('success', '動画情報を更新しました。');
    } catch (err) {
      if (err instanceof ApiError) {
        setModalError(err.message);
        setModalFieldErrors(err.errors);
      } else {
        setModalError('動画情報の更新に失敗しました。');
      }
    } finally {
      setModalSaving(false);
    }
  };

  const handleDeleteConfirm = async (movie: Movie) => {
    setModalSaving(true);
    try {
      await movieApi.delete(movie.id);
      setDeleteTarget(null);
      showToast('success', `動画 (#${movie.id}) を削除しました。`);
      await fetchMovies();
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : '削除に失敗しました。');
    } finally {
      setModalSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Film className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">Movies Manager</h1>
              <p className="text-xs text-slate-500">
                {data
                  ? `全 ${data.totalElements.toLocaleString()} 件ヒット`
                  : 'movieinfo + movie_stats 統合管理'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  viewMode === 'table'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TableIcon className="h-3.5 w-3.5" />
                テーブル
              </button>
              <button
                type="button"
                onClick={() => setViewMode('card')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  viewMode === 'card'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                カード
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setModalFieldErrors([]);
                setFormModalState({ open: true, movie: null });
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-xs hover:bg-indigo-700"
            >
              <Plus className="h-4 w-4" />
              新規登録
            </button>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="mx-auto max-w-7xl space-y-4 px-4 py-6 sm:px-6">
        <SearchFilterBar
          filters={draftFilters}
          sortField={sortField}
          sortDirection={sortDirection}
          pageSize={pageSize}
          loading={loading}
          onFiltersChange={setDraftFilters}
          onClearQuery={handleClearQuery}
          onSubmit={handleSearchSubmit}
          onReset={handleReset}
          onSortChange={handleSortChange}
          onPageSizeChange={handlePageSizeChange}
        />

        {listError && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{listError}</span>
          </div>
        )}

        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            動画一覧を読み込み中...
          </div>
        ) : data && data.content.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500">
            条件に一致する動画が見つかりませんでした。検索条件を変更してお試しください。
          </div>
        ) : data ? (
          <>
            <div className={loading ? 'opacity-60 transition-opacity' : ''}>
              {viewMode === 'table' ? (
                <MovieTable
                  movies={data.content}
                  sortField={sortField}
                  sortDirection={sortDirection}
                  busyUid={busyUid}
                  onHeaderSort={handleHeaderSort}
                  onEditStats={(movie) => {
                    setModalError(null);
                    setStatsTarget(movie);
                  }}
                  onEditMovie={(movie) => {
                    setModalError(null);
                    setModalFieldErrors([]);
                    setFormModalState({ open: true, movie });
                  }}
                  onDeleteMovie={setDeleteTarget}
                  onIncrementAccess={handleIncrementAccess}
                />
              ) : (
                <MovieCards
                  movies={data.content}
                  busyUid={busyUid}
                  onEditStats={(movie) => {
                    setModalError(null);
                    setStatsTarget(movie);
                  }}
                  onEditMovie={(movie) => {
                    setModalError(null);
                    setModalFieldErrors([]);
                    setFormModalState({ open: true, movie });
                  }}
                  onDeleteMovie={setDeleteTarget}
                  onIncrementAccess={handleIncrementAccess}
                />
              )}
            </div>

            <Pagination
              page={data.page}
              size={data.size}
              totalElements={data.totalElements}
              totalPages={data.totalPages}
              loading={loading}
              onPageChange={setPage}
            />
          </>
        ) : null}
      </main>

      {/* Modals */}
      {statsTarget && (
        <MovieStatsModal
          movie={statsTarget}
          saving={modalSaving}
          errorMessage={modalError}
          onClose={() => setStatsTarget(null)}
          onSave={handleSaveStats}
        />
      )}

      {formModalState.open && (
        <MovieFormModal
          movie={formModalState.movie}
          saving={modalSaving}
          errorMessage={modalError}
          fieldErrors={modalFieldErrors}
          onClose={() => setFormModalState({ open: false, movie: null })}
          onCreate={handleCreateMovie}
          onUpdate={handleUpdateMovie}
        />
      )}

      {deleteTarget && (
        <DeleteConfirmModal
          movie={deleteTarget}
          deleting={modalSaving}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
            toast.type === 'success' ? 'bg-slate-900 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          ) : (
            <AlertCircle className="h-4 w-4 text-white" />
          )}
          {toast.message}
        </div>
      )}
    </div>
  );
}
