import {
  AlertCircle,
  CheckCircle2,
  Database,
  Film,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  Table as TableIcon,
} from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ApiError, movieApi } from './api/movieApi';
import { DeleteConfirmModal } from './components/DeleteConfirmModal';
import { MovieCards } from './components/MovieCards';
import { MovieDetailView } from './components/MovieDetailView';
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
  type MovieStatsRequest,
  type MovieUpdateRequest,
  type SortDirection,
  type SortField,
  type ValidationErrorDetail,
} from './types/movie';
import { buildVlcLaunchUrl } from './utils/format';
import { filterAndSortMovies } from './utils/movieFilter';

type ViewMode = 'table' | 'card';

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('table');
  const [filters, setFilters] = useState<FilterFormState>(INITIAL_FILTER_STATE);
  const deferredFilters = useDeferredValue(filters);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [sortField, setSortField] = useState<SortField>('id');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // All movies cached in browser memory (loaded once on initial mount)
  const [allMovies, setAllMovies] = useState<Movie[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Modals
  const [selectedMovieId, setSelectedMovieId] = useState<number | null>(null);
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

  const loadAllMovies = useCallback(async (showSuccessToast = false) => {
    setLoading(true);
    setLoadError(null);
    try {
      const movies = await movieApi.findAll();
      setAllMovies(movies);
      setInitialized(true);
      if (showSuccessToast) {
        showToast('success', `DB から全 ${movies.length.toLocaleString()} 件を再読込しました。`);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setLoadError(`${err.message} (${err.code})`);
      } else {
        setLoadError('バックエンド API への接続に失敗しました。起動状態を確認してください。');
      }
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  // Load all movies once on mount
  useEffect(() => {
    void loadAllMovies(false);
  }, [loadAllMovies]);

  // Client-side instant filtering & sorting (zero DB access)
  const { items: filteredMovies, rangeError } = useMemo(
    () => filterAndSortMovies(allMovies, deferredFilters, sortField, sortDirection),
    [allMovies, deferredFilters, sortField, sortDirection],
  );

  const totalElements = filteredMovies.length;
  const totalPages = Math.ceil(totalElements / pageSize);
  const safePage = totalPages > 0 ? Math.min(page, totalPages - 1) : 0;
  const pagedMovies = useMemo(() => {
    const start = safePage * pageSize;
    return filteredMovies.slice(start, start + pageSize);
  }, [filteredMovies, safePage, pageSize]);

  const selectedIndex = useMemo(
    () => (selectedMovieId === null ? -1 : filteredMovies.findIndex((m) => m.id === selectedMovieId)),
    [filteredMovies, selectedMovieId],
  );
  const selectedMovie = selectedIndex >= 0 ? filteredMovies[selectedIndex] : null;

  const handleFiltersChange = (next: FilterFormState) => {
    setPage(0);
    setFilters(next);
  };

  const handleClearQuery = () => {
    setPage(0);
    setFilters((prev) => ({ ...prev, q: '' }));
  };

  const handleReset = () => {
    setFilters(INITIAL_FILTER_STATE);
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

  const replaceMovieInCache = (updated: Movie) => {
    setAllMovies((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  };

  const handleIncrementAccess = async (movie: Movie) => {
    setBusyUid(movie.uid);
    try {
      const updated = await movieApi.incrementAccess(movie.uid);
      replaceMovieInCache(updated);
      showToast('success', `アクセス回数を ${updated.accessCount} に更新しました。`);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'アクセス回数の更新に失敗しました。');
    } finally {
      setBusyUid(null);
    }
  };

  const handlePlayVideo = async (movie: Movie, shouldIncrement: boolean) => {
    if (!movie.path) {
      showToast('error', '動画パスが設定されていません。');
      return;
    }

    // Launch local kidou.bat via registered custom URL protocol (e.g. vlc:<encodedPath>)
    const launchUrl = buildVlcLaunchUrl(movie.path);
    window.location.href = launchUrl;

    if (!shouldIncrement) {
      return;
    }

    setBusyUid(movie.uid);
    try {
      const updated = await movieApi.incrementAccess(movie.uid);
      replaceMovieInCache(updated);
      showToast('success', `VLC 起動リクエスト送信（アクセス回数: ${updated.accessCount} 回）`);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'アクセス回数の更新に失敗しました。');
    } finally {
      setBusyUid(null);
    }
  };

  const handleUpdateFavoriteInline = async (movie: Movie, nextFavoriteLevel: number) => {
    setModalSaving(true);
    try {
      const updated = await movieApi.upsertStats(movie.uid, {
        favoriteLevel: nextFavoriteLevel,
        keywords: movie.keywords,
      });
      replaceMovieInCache(updated);
      showToast('success', `お気に入り度を ${updated.favoriteLevel} に更新しました。`);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : 'お気に入り度の更新に失敗しました。');
    } finally {
      setModalSaving(false);
    }
  };

  const handleSaveStatsInline = async (uid: string, payload: MovieStatsRequest) => {
    setModalSaving(true);
    try {
      const updated = await movieApi.upsertStats(uid, payload);
      replaceMovieInCache(updated);
      showToast('success', 'キーワードを更新しました。');
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : '統計情報の更新に失敗しました。');
    } finally {
      setModalSaving(false);
    }
  };

  const handleSaveStats = async (uid: string, payload: MovieStatsRequest) => {
    setModalSaving(true);
    setModalError(null);
    try {
      const updated = await movieApi.upsertStats(uid, payload);
      replaceMovieInCache(updated);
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
      const created = await movieApi.create(payload);
      setAllMovies((prev) => [created, ...prev]);
      setFormModalState({ open: false, movie: null });
      showToast('success', '新規動画を登録しました。');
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
      replaceMovieInCache(updated);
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
      setAllMovies((prev) => prev.filter((item) => item.id !== movie.id));
      setSelectedMovieId((prev) => (prev === movie.id ? null : prev));
      setDeleteTarget(null);
      showToast('success', `動画 (#${movie.id}) を削除しました。`);
    } catch (err) {
      showToast('error', err instanceof ApiError ? err.message : '削除に失敗しました。');
    } finally {
      setModalSaving(false);
    }
  };

  const isFilteringStale = filters !== deferredFilters;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={() => setSelectedMovieId(null)}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Film className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900">Movies Manager</h1>
              <p className="flex items-center gap-1.5 text-xs text-slate-500">
                <Database className="h-3 w-3 text-emerald-600" />
                {initialized
                  ? `キャッシュ ${allMovies.length.toLocaleString()} 件中 ${totalElements.toLocaleString()} 件表示（即時検索・DBアクセスなし）`
                  : '全件データを読み込み中...'}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAllMovies(true)}
              title="DB から最新データを再読込"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              DB再読込
            </button>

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
        {selectedMovie ? (
          <MovieDetailView
            movie={selectedMovie}
            busyUid={busyUid}
            savingStats={modalSaving}
            hasPrev={selectedIndex > 0}
            hasNext={selectedIndex >= 0 && selectedIndex < filteredMovies.length - 1}
            onBack={() => setSelectedMovieId(null)}
            onPrev={() => {
              if (selectedIndex > 0) {
                setSelectedMovieId(filteredMovies[selectedIndex - 1].id);
              }
            }}
            onNext={() => {
              if (selectedIndex >= 0 && selectedIndex < filteredMovies.length - 1) {
                setSelectedMovieId(filteredMovies[selectedIndex + 1].id);
              }
            }}
            onUpdateFavoriteInline={handleUpdateFavoriteInline}
            onSaveStatsInline={handleSaveStatsInline}
            onPlayVideo={handlePlayVideo}
            onEditMovie={(movie) => {
              setModalError(null);
              setModalFieldErrors([]);
              setFormModalState({ open: true, movie });
            }}
            onDeleteMovie={setDeleteTarget}
          />
        ) : (
          <>
            <SearchFilterBar
              filters={filters}
              sortField={sortField}
              sortDirection={sortDirection}
              pageSize={pageSize}
              loading={loading}
              onFiltersChange={handleFiltersChange}
              onClearQuery={handleClearQuery}
              onReset={handleReset}
              onSortChange={handleSortChange}
              onPageSizeChange={handlePageSizeChange}
            />

            {(loadError || rangeError) && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{loadError ?? rangeError}</span>
              </div>
            )}

            {loading && !initialized ? (
              <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
                <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                全動画データを DB から読み込み中...
              </div>
            ) : totalElements === 0 && !rangeError ? (
              <div className="rounded-xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500">
                条件に一致する動画が見つかりませんでした。検索条件を変更してお試しください。
              </div>
            ) : totalElements > 0 ? (
              <>
                <div className={isFilteringStale ? 'opacity-70 transition-opacity' : ''}>
                  {viewMode === 'table' ? (
                    <MovieTable
                      movies={pagedMovies}
                      sortField={sortField}
                      sortDirection={sortDirection}
                      busyUid={busyUid}
                      onHeaderSort={handleHeaderSort}
                      onSelectMovie={(movie) => setSelectedMovieId(movie.id)}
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
                      movies={pagedMovies}
                      busyUid={busyUid}
                      onSelectMovie={(movie) => setSelectedMovieId(movie.id)}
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
                  page={safePage}
                  size={pageSize}
                  totalElements={totalElements}
                  totalPages={totalPages}
                  loading={loading}
                  onPageChange={setPage}
                />
              </>
            ) : null}
          </>
        )}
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
