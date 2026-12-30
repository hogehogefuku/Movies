import {
  AlertCircle,
  CheckCircle2,
  Database,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  RefreshCw,
  RotateCcw,
  Settings,
  Shuffle,
  Sparkles,
  Table as TableIcon,
  X,
} from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { adminApi } from './api/adminApi';
import { ApiError, movieApi } from './api/movieApi';
import { AdminView } from './components/AdminView';
import { MovieCards } from './components/MovieCards';
import { MovieDetailView } from './components/MovieDetailView';
import { MovieFormModal } from './components/MovieFormModal';
import { MovieStatsModal } from './components/MovieStatsModal';
import { MovieTable } from './components/MovieTable';
import { Pagination } from './components/Pagination';
import { PictureCatalogView } from './components/PictureCatalogView';
import { SearchFilterBar } from './components/SearchFilterBar';
import { MAX_VLC_GRID_SLOTS, VlcGridTray } from './components/VlcGridTray';
import {
  INITIAL_FILTER_STATE,
  type FilterFormState,
  type Movie,
  type MovieStatsRequest,
  type MovieUpdateRequest,
  type SearchPreset,
  type SortDirection,
  type SortField,
  type ValidationErrorDetail,
} from './types/movie';
import {
  applyUiAnimation,
  applyUiTheme,
  normalizeUiAnimationLevel,
  normalizeUiThemeId,
  readCachedUiAnimation,
  readCachedUiTheme,
  writeCachedUiAnimation,
  writeCachedUiTheme,
  type UiAnimationLevel,
  type UiAppearanceSettings,
  type UiThemeId,
} from './types/theme';
import {
  DAILY_PICKUP_COUNT,
  formatDisplayDateKey,
  formatLocalDateKey,
  pickDailyMovies,
  pickRandomMovies,
} from './utils/dailyPickup';
import {
  buildVlcCloseAllUrl,
  buildVlcGridLaunchUrl,
  buildVlcLaunchUrl,
  buildVlcMultiMovieGridEntries,
  canUseVlcPlayback,
  isAppleMobileDevice,
} from './utils/format';
import { filterAndSortMovies } from './utils/movieFilter';

type ViewMode = 'table' | 'card';
type AppSection = 'videos' | 'images' | 'admin';

interface ParsedHashRoute {
  section: AppSection;
  imagePath: string;
}

function parseHashRoute(rawHash: string): ParsedHashRoute {
  const cleaned = rawHash.replace(/^#\/?/, '');
  const [routePart, queryPart] = cleaned.split('?');
  if (routePart === 'images') {
    const sp = new URLSearchParams(queryPart ?? '');
    return { section: 'images', imagePath: sp.get('path') ?? '' };
  }
  if (routePart === 'admin') {
    return { section: 'admin', imagePath: '' };
  }
  return { section: 'videos', imagePath: '' };
}

function buildHashRoute(section: AppSection, imagePath = ''): string {
  if (section === 'images') {
    return imagePath ? `#/images?path=${encodeURIComponent(imagePath)}` : '#/images';
  }
  if (section === 'admin') {
    return '#/admin';
  }
  return '#/videos';
}

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

export default function App() {
  const initialRoute = useMemo(() => parseHashRoute(window.location.hash), []);
  const [section, setSection] = useState<AppSection>(initialRoute.section);
  const [imagePath, setImagePath] = useState<string>(initialRoute.imagePath);
  const [viewMode, setViewMode] = useState<ViewMode>('card');
  const [filters, setFilters] = useState<FilterFormState>(INITIAL_FILTER_STATE);
  const deferredFilters = useDeferredValue(filters);
  const isAppleMobile = useMemo(() => isAppleMobileDevice(), []);
  const showVlc = useMemo(() => canUseVlcPlayback(), []);
  const [pickupActive, setPickupActive] = useState(false);
  const [pickupDateKey, setPickupDateKey] = useState(() => formatLocalDateKey());
  const [pickupReroll, setPickupReroll] = useState(0);
  const [vlcGridIds, setVlcGridIds] = useState<number[]>([]);
  const [vlcGridSkipIntro, setVlcGridSkipIntro] = useState(true);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(() => (isAppleMobile ? 24 : 25));
  const [sortField, setSortField] = useState<SortField>('accessCount');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // All movies cached in browser memory (loaded once on initial mount)
  const [allMovies, setAllMovies] = useState<Movie[]>([]);
  const [searchPresets, setSearchPresets] = useState<SearchPreset[]>([]);
  const [uiTheme, setUiTheme] = useState<UiThemeId>(() => readCachedUiTheme());
  const [uiAnimation, setUiAnimation] = useState<UiAnimationLevel>(() => readCachedUiAnimation());
  const [initialized, setInitialized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Modals
  const [selectedMovieId, setSelectedMovieId] = useState<number | null>(null);
  const [statsTarget, setStatsTarget] = useState<Movie | null>(null);
  const [editTarget, setEditTarget] = useState<Movie | null>(null);
  const [modalSaving, setModalSaving] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalFieldErrors, setModalFieldErrors] = useState<ValidationErrorDetail[]>([]);

  // Toast
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
  }, []);

  useEffect(() => {
    const handleHashChange = () => {
      const next = parseHashRoute(window.location.hash);
      setSection(next.section);
      setImagePath(next.imagePath);
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigateSection = useCallback((nextSection: AppSection, nextImagePath = '') => {
    const targetHash = buildHashRoute(nextSection, nextImagePath);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
    setSection(nextSection);
    if (nextSection === 'images') {
      setImagePath(nextImagePath);
    }
    if (nextSection !== 'videos') {
      setSelectedMovieId(null);
    }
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

  // Apply active UI theme & animation level to <html>
  useEffect(() => {
    applyUiTheme(uiTheme);
  }, [uiTheme]);

  useEffect(() => {
    applyUiAnimation(uiAnimation);
  }, [uiAnimation]);

  // Sync shared UI theme & animation from backend on startup
  useEffect(() => {
    let active = true;
    adminApi
      .getUiTheme()
      .then((res) => {
        if (active) {
          const nextTheme = normalizeUiThemeId(res.theme);
          const nextAnim = normalizeUiAnimationLevel(res.animation);
          setUiTheme(nextTheme);
          setUiAnimation(nextAnim);
          writeCachedUiTheme(nextTheme);
          writeCachedUiAnimation(nextAnim);
        }
      })
      .catch(() => {
        // Keep cached/default theme if backend is temporarily unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAppearanceChanged = useCallback((next: UiAppearanceSettings) => {
    setUiTheme(next.theme);
    setUiAnimation(next.animation);
    writeCachedUiTheme(next.theme);
    writeCachedUiAnimation(next.animation);
  }, []);

  // Load search preset chips from backend API (fallback to static public/search-presets.json)
  useEffect(() => {
    let active = true;
    const filterValid = (items: unknown): SearchPreset[] =>
      Array.isArray(items)
        ? items.filter(
            (item): item is SearchPreset =>
              Boolean(item) &&
              typeof (item as SearchPreset).label === 'string' &&
              typeof (item as SearchPreset).value === 'string' &&
              (item as SearchPreset).label.trim().length > 0 &&
              (item as SearchPreset).value.trim().length > 0,
          )
        : [];

    adminApi
      .getSearchPresets()
      .then((items) => {
        if (active) {
          setSearchPresets(filterValid(items));
        }
      })
      .catch(() =>
        fetch(`${import.meta.env.BASE_URL}search-presets.json`)
          .then((res) => (res.ok ? (res.json() as Promise<SearchPreset[]>) : []))
          .then((items) => {
            if (active) {
              setSearchPresets(filterValid(items));
            }
          })
          .catch(() => {
            // Preset file is optional
          }),
      );
    return () => {
      active = false;
    };
  }, []);

  // Client-side instant filtering & sorting (zero DB access)
  const { items: filteredMovies, rangeError } = useMemo(
    () => filterAndSortMovies(allMovies, deferredFilters, sortField, sortDirection),
    [allMovies, deferredFilters, sortField, sortDirection],
  );

  const pickupMovies = useMemo(
    () =>
      pickupActive
        ? pickDailyMovies(allMovies, pickupDateKey, DAILY_PICKUP_COUNT, pickupReroll)
        : [],
    [allMovies, pickupActive, pickupDateKey, pickupReroll],
  );

  const activeMovies = pickupActive ? pickupMovies : filteredMovies;
  const totalElements = activeMovies.length;
  const totalPages = pickupActive ? (totalElements > 0 ? 1 : 0) : Math.ceil(totalElements / pageSize);
  const safePage = totalPages > 0 ? Math.min(page, totalPages - 1) : 0;
  const pagedMovies = useMemo(() => {
    if (pickupActive) {
      return activeMovies;
    }
    const start = safePage * pageSize;
    return activeMovies.slice(start, start + pageSize);
  }, [activeMovies, pageSize, pickupActive, safePage]);

  const selectedIndex = useMemo(
    () => (selectedMovieId === null ? -1 : activeMovies.findIndex((m) => m.id === selectedMovieId)),
    [activeMovies, selectedMovieId],
  );
  const selectedMovie = useMemo(() => {
    if (selectedMovieId === null) {
      return null;
    }
    if (selectedIndex >= 0) {
      return activeMovies[selectedIndex];
    }
    return allMovies.find((m) => m.id === selectedMovieId) ?? null;
  }, [activeMovies, allMovies, selectedIndex, selectedMovieId]);

  const vlcGridMovies = useMemo(() => {
    if (vlcGridIds.length === 0) {
      return [];
    }
    const byId = new Map(allMovies.map((m) => [m.id, m]));
    return vlcGridIds.map((id) => byId.get(id)).filter((m): m is Movie => Boolean(m));
  }, [allMovies, vlcGridIds]);

  const handleToggleVlcGridMovie = useCallback(
    (movie: Movie) => {
      if (!movie.path) {
        showToast('error', '動画パスが設定されていないため 6 枠に追加できません。');
        return;
      }
      if (vlcGridIds.includes(movie.id)) {
        setVlcGridIds((prev) => prev.filter((id) => id !== movie.id));
        return;
      }
      if (vlcGridIds.length >= MAX_VLC_GRID_SLOTS) {
        showToast('error', '6 枠すべて埋まっています。トレイから枠を空けてから追加してください。');
        return;
      }
      setVlcGridIds((prev) => (prev.includes(movie.id) ? prev : [...prev, movie.id]));
    },
    [showToast, vlcGridIds],
  );

  const handleRemoveVlcGridMovie = useCallback((movieId: number) => {
    setVlcGridIds((prev) => prev.filter((id) => id !== movieId));
  }, []);

  const handleMoveVlcGridMovie = useCallback((fromIndex: number, toIndex: number) => {
    setVlcGridIds((prev) => {
      if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const handleLaunchVlcGridTray = useCallback(() => {
    const playableMovies = vlcGridMovies.filter((m) => Boolean(m.path && m.path.trim().length > 0));
    const entries = buildVlcMultiMovieGridEntries(playableMovies, vlcGridSkipIntro);
    if (entries.length === 0) {
      showToast('error', '再生できる動画が選択されていません。');
      return;
    }
    window.location.href = buildVlcGridLaunchUrl(entries);
    showToast(
      'success',
      `6画面 VLC 起動リクエストを送信しました（${entries.length} 本 / アクセス回数 +1）`,
    );

    const uniqueUids = Array.from(new Set(playableMovies.map((m) => m.uid)));
    void Promise.allSettled(uniqueUids.map((uid) => movieApi.incrementAccess(uid))).then(
      (results) => {
        const updatedById = new Map<number, Movie>();
        let failedCount = 0;
        for (const res of results) {
          if (res.status === 'fulfilled') {
            updatedById.set(res.value.id, res.value);
          } else {
            failedCount += 1;
          }
        }
        if (updatedById.size > 0) {
          setAllMovies((prev) => prev.map((item) => updatedById.get(item.id) ?? item));
        }
        if (failedCount > 0) {
          showToast('error', `一部の動画（${failedCount} 件）のアクセス回数更新に失敗しました。`);
        }
      },
    );
  }, [showToast, vlcGridMovies, vlcGridSkipIntro]);

  const handleCloseAllVlc = useCallback(() => {
    window.location.href = buildVlcCloseAllUrl();
  }, []);

  const handleLaunchRandomVlcGrid = useCallback(() => {
    const candidates = activeMovies.filter((m) => Boolean(m.path && m.path.trim().length > 0));
    const picked = pickRandomMovies(candidates, MAX_VLC_GRID_SLOTS);
    const entries = buildVlcMultiMovieGridEntries(picked, vlcGridSkipIntro);
    if (entries.length === 0) {
      showToast('error', '再生できる動画が一覧にありません。');
      return;
    }
    setVlcGridIds(picked.map((m) => m.id));
    window.location.href = buildVlcGridLaunchUrl(entries);
    showToast(
      'success',
      `ランダム ${entries.length} 画面 VLC を起動しました（再生数カウントなし）`,
    );
  }, [activeMovies, showToast, vlcGridSkipIntro]);

  const handleToggleDailyPickup = () => {
    const todayKey = formatLocalDateKey();
    setPickupDateKey(todayKey);
    setSelectedMovieId(null);
    setPage(0);
    if (pickupActive) {
      setPickupActive(false);
    } else {
      setPickupReroll(0);
      setPickupActive(true);
    }
  };

  const handleFiltersChange = (next: FilterFormState) => {
    setPage(0);
    setFilters(next);
  };

  const handleClearQuery = () => {
    setPage(0);
    setFilters((prev) => ({ ...prev, q: '' }));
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

  const handleRecordStreamAccess = async (movie: Movie) => {
    setBusyUid(movie.uid);
    try {
      const updated = await movieApi.incrementAccess(movie.uid);
      replaceMovieInCache(updated);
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

  const handleUpdateMovie = async (id: number, payload: MovieUpdateRequest) => {
    setModalSaving(true);
    setModalError(null);
    setModalFieldErrors([]);
    try {
      const updated = await movieApi.update(id, payload);
      replaceMovieInCache(updated);
      setEditTarget(null);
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

  const isFilteringStale = filters !== deferredFilters;
  const isVlcTrayVisible = showVlc && section === 'videos' && vlcGridMovies.length > 0;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Header (Layout A: Top Tabs + Right Admin Button) */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => {
                navigateSection('videos');
                setSelectedMovieId(null);
                setPickupActive(false);
              }}
              className="flex items-center gap-2.5 text-left"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                <Film className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg">
                  Media Manager
                </h1>
                <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                  {section === 'videos' ? (
                    <>
                      <Database className="h-3 w-3 text-emerald-600" />
                      {initialized
                        ? pickupActive
                          ? `今日のピックアップ ${totalElements.toLocaleString()} 件表示（全 ${allMovies.length.toLocaleString()} 件中）`
                          : `動画 ${allMovies.length.toLocaleString()} 件中 ${totalElements.toLocaleString()} 件表示`
                        : '全件データを読み込み中...'}
                    </>
                  ) : section === 'images' ? (
                    'NAS 静止画ビューア（Vol1/Pictures）'
                  ) : (
                    'システム・データ管理'
                  )}
                </p>
              </div>
            </button>

            <nav
              aria-label="メインメニュー"
              className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                onClick={() => {
                  navigateSection('videos');
                  setSelectedMovieId(null);
                  setPickupActive(false);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  section === 'videos'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                動画
              </button>
              <button
                type="button"
                onClick={() => navigateSection('images', imagePath)}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  section === 'images'
                    ? 'bg-white text-indigo-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                静止画
              </button>
            </nav>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {section === 'videos' && (
              <>
                <button
                  type="button"
                  disabled={!initialized || allMovies.length === 0}
                  onClick={handleToggleDailyPickup}
                  title="今日の日付をシードにして 24 本のおすすめ動画をランダム選出します"
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                    pickupActive
                      ? 'border-amber-500 bg-amber-500 font-semibold text-white shadow-xs hover:bg-amber-600'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  今日のピックアップ
                </button>

                {showVlc && (
                  <button
                    type="button"
                    disabled={!initialized || activeMovies.length === 0}
                    onClick={handleLaunchRandomVlcGrid}
                    title="現在の一覧からランダムに 6 本選んで VLC 並列再生（再生数カウントなし）"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    ランダム 6 画面
                  </button>
                )}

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
                    onClick={() => {
                      setViewMode('table');
                      setSelectedMovieId(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                      viewMode === 'table' && selectedMovie === null
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <TableIcon className="h-3.5 w-3.5" />
                    テーブル
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('card');
                      setSelectedMovieId(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                      viewMode === 'card' && selectedMovie === null
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                    カード
                  </button>
                </div>
              </>
            )}

            <button
              type="button"
              onClick={() => navigateSection('admin')}
              title="管理者メニュー"
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                section === 'admin'
                  ? 'border-slate-800 bg-slate-800 text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Settings className="h-3.5 w-3.5" />
              管理
            </button>
          </div>
        </div>
      </header>

      {/* Main */}
      <main
        className={`mx-auto max-w-[1440px] space-y-4 px-4 py-6 sm:px-6 ${
          isVlcTrayVisible ? 'pb-36 lg:pb-28' : ''
        }`}
      >
        {section === 'images' ? (
          <div key="section-images" className="anim-view-enter">
            <PictureCatalogView
              folderPath={imagePath}
              animationLevel={uiAnimation}
              onNavigateFolderPath={(nextPath) => navigateSection('images', nextPath)}
              onNotify={showToast}
            />
          </div>
        ) : section === 'admin' ? (
          <div key="section-admin" className="anim-view-enter">
            <AdminView
              onBackToVideos={() => navigateSection('videos')}
              onNotify={showToast}
              onRefreshMovies={() => void loadAllMovies(false)}
              onSearchPresetsUpdated={(next) => setSearchPresets(next)}
              currentTheme={uiTheme}
              currentAnimation={uiAnimation}
              onAppearanceChanged={handleAppearanceChanged}
            />
          </div>
        ) : selectedMovie ? (
          <MovieDetailView
            key={`movie-detail-${selectedMovie.id}`}
            movie={selectedMovie}
            busyUid={busyUid}
            savingStats={modalSaving}
            hasPrev={selectedIndex > 0}
            hasNext={selectedIndex >= 0 && selectedIndex < activeMovies.length - 1}
            animationLevel={uiAnimation}
            vlcGridSlotNumber={
              vlcGridIds.includes(selectedMovie.id)
                ? vlcGridIds.indexOf(selectedMovie.id) + 1
                : null
            }
            onToggleVlcGridMovie={handleToggleVlcGridMovie}
            onBack={() => setSelectedMovieId(null)}
            onPrev={() => {
              if (selectedIndex > 0) {
                setSelectedMovieId(activeMovies[selectedIndex - 1].id);
              }
            }}
            onNext={() => {
              if (selectedIndex >= 0 && selectedIndex < activeMovies.length - 1) {
                setSelectedMovieId(activeMovies[selectedIndex + 1].id);
              }
            }}
            onUpdateFavoriteInline={handleUpdateFavoriteInline}
            onSaveStatsInline={handleSaveStatsInline}
            onPlayVlc={handlePlayVideo}
            onRecordStreamAccess={handleRecordStreamAccess}
            onEditMovie={(movie) => {
              setModalError(null);
              setModalFieldErrors([]);
              setEditTarget(movie);
            }}
          />
        ) : (
          <>
            {pickupActive ? (
              <div className="anim-view-enter flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50/70 px-4 py-3.5 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-xs">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        今日のピックアップ（{formatDisplayDateKey(pickupDateKey)}）
                      </h2>
                      {pickupReroll > 0 && (
                        <span className="rounded-full border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          引き直し #{pickupReroll}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600">
                      全 {allMovies.length.toLocaleString()} 件から日付シードで{' '}
                      {totalElements.toLocaleString()} 本をランダム選出しています（同じ日なら PC・iPad
                      共通のラインナップ）。
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPickupReroll((prev) => prev + 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    別の 24 本を引く
                  </button>
                  {pickupReroll > 0 && (
                    <button
                      type="button"
                      onClick={() => setPickupReroll(0)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      今日の固定 24 本に戻す
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPickupActive(false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    通常一覧に戻る
                  </button>
                </div>
              </div>
            ) : (
              <SearchFilterBar
                filters={filters}
                presets={searchPresets}
                sortField={sortField}
                sortDirection={sortDirection}
                pageSize={pageSize}
                onFiltersChange={handleFiltersChange}
                onClearQuery={handleClearQuery}
                onSortChange={handleSortChange}
                onPageSizeChange={handlePageSizeChange}
              />
            )}

            {(loadError || (!pickupActive && rangeError)) && (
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
            ) : totalElements === 0 && (pickupActive || !rangeError) ? (
              <div className="rounded-xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500">
                条件に一致する動画が見つかりませんでした。検索条件を変更してお試しください。
              </div>
            ) : totalElements > 0 ? (
              <>
                {!pickupActive && (
                  <Pagination
                    page={safePage}
                    size={pageSize}
                    totalElements={totalElements}
                    totalPages={totalPages}
                    loading={loading}
                    onPageChange={setPage}
                  />
                )}

                <div className={!pickupActive && isFilteringStale ? 'opacity-70 transition-opacity' : ''}>
                  {viewMode === 'table' ? (
                    <MovieTable
                      movies={pagedMovies}
                      sortField={sortField}
                      sortDirection={sortDirection}
                      busyUid={busyUid}
                      vlcGridMovieIds={vlcGridIds}
                      onToggleVlcGridMovie={handleToggleVlcGridMovie}
                      onHeaderSort={handleHeaderSort}
                      onSelectMovie={(movie) => setSelectedMovieId(movie.id)}
                      onEditStats={(movie) => {
                        setModalError(null);
                        setStatsTarget(movie);
                      }}
                      onEditMovie={(movie) => {
                        setModalError(null);
                        setModalFieldErrors([]);
                        setEditTarget(movie);
                      }}
                      onPlayVideo={(movie) => void handlePlayVideo(movie, true)}
                    />
                  ) : (
                    <MovieCards
                      key={
                        pickupActive
                          ? `pickup-${pickupDateKey}-${pickupReroll}`
                          : `cards-p${safePage}-s${pageSize}-${sortField}-${sortDirection}`
                      }
                      movies={pagedMovies}
                      busyUid={busyUid}
                      animationLevel={uiAnimation}
                      vlcGridMovieIds={vlcGridIds}
                      onToggleVlcGridMovie={handleToggleVlcGridMovie}
                      onSelectMovie={(movie) => setSelectedMovieId(movie.id)}
                      onEditStats={(movie) => {
                        setModalError(null);
                        setStatsTarget(movie);
                      }}
                      onPlayVideo={(movie) => void handlePlayVideo(movie, true)}
                    />
                  )}
                </div>

                {!pickupActive && (
                  <Pagination
                    page={safePage}
                    size={pageSize}
                    totalElements={totalElements}
                    totalPages={totalPages}
                    loading={loading}
                    onPageChange={setPage}
                  />
                )}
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
          animationLevel={uiAnimation}
          onClose={() => setStatsTarget(null)}
          onSave={handleSaveStats}
        />
      )}

      {editTarget && (
        <MovieFormModal
          movie={editTarget}
          saving={modalSaving}
          errorMessage={modalError}
          fieldErrors={modalFieldErrors}
          onClose={() => setEditTarget(null)}
          onUpdate={handleUpdateMovie}
        />
      )}

      {/* Bottom 6-slot VLC Multi-Movie Tray (PC only) */}
      {isVlcTrayVisible && (
        <VlcGridTray
          selectedMovies={vlcGridMovies}
          skipIntro={vlcGridSkipIntro}
          onToggleSkipIntro={() => setVlcGridSkipIntro((prev) => !prev)}
          onSelectMovie={(movie) => setSelectedMovieId(movie.id)}
          onRemoveMovie={handleRemoveVlcGridMovie}
          onMoveMovie={handleMoveVlcGridMovie}
          onClearAll={() => setVlcGridIds([])}
          onLaunchGrid={handleLaunchVlcGridTray}
          onCloseAllVlc={handleCloseAllVlc}
        />
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`anim-toast-enter fixed right-5 z-50 flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg ${
            isVlcTrayVisible ? 'bottom-28 lg:bottom-24' : 'bottom-5'
          } ${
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
