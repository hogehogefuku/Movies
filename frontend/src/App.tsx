import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  Database,
  Film,
  History,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Shuffle,
  Sparkles,
  Star,
  Table as TableIcon,
  Tag,
  X,
} from 'lucide-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { adminApi } from './api/adminApi';
import { ApiError, movieApi } from './api/movieApi';
import { AdminView, type AdminTab } from './components/AdminView';
import { MovieCards } from './components/MovieCards';
import { MovieDetailView } from './components/MovieDetailView';
import { MovieFormModal } from './components/MovieFormModal';
import { MovieStatsModal } from './components/MovieStatsModal';
import { MovieTable } from './components/MovieTable';
import { Pagination } from './components/Pagination';
import { PictureCatalogView } from './components/PictureCatalogView';
import { PlayHistoryView } from './components/PlayHistoryView';
import { SearchFilterBar } from './components/SearchFilterBar';
import {
  MAX_VLC_GRID_SLOTS,
  VlcGridTray,
  type ResolvedVlcTraySlot,
} from './components/VlcGridTray';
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
import type { MoviePlayHistoryItem, PlayHistorySource } from './types/playHistory';
import type { VlcScenario, VlcScenarioSlot, VlcScenarioSortMode } from './types/vlcScenario';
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
  canUseVlcPlayback,
  isAppleMobileDevice,
  type VlcGridEntry,
} from './utils/format';
import { filterAndSortMovies } from './utils/movieFilter';
import {
  collectDistinctScenarioTags,
  filterAndSortScenarios,
  formatScenarioTime,
  normalizeScenario,
  readScenarioLastUsedMap,
  recordScenarioUsed,
} from './utils/vlcScenario';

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

interface VlcTraySlotState {
  key: string;
  movieId: number;
  startTimeSeconds: number | null;
}

let traySlotKeySeq = 0;
function nextTraySlotKey(): string {
  traySlotKeySeq += 1;
  return `tray-${traySlotKeySeq}`;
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
  const [historyActive, setHistoryActive] = useState(false);
  const [playHistory, setPlayHistory] = useState<MoviePlayHistoryItem[]>([]);
  const [playHistoryLoading, setPlayHistoryLoading] = useState(false);
  const [playHistoryError, setPlayHistoryError] = useState<string | null>(null);
  const [pickupDateKey, setPickupDateKey] = useState(() => formatLocalDateKey());
  const [pickupReroll, setPickupReroll] = useState(0);
  const [activeScenarioId, setActiveScenarioId] = useState<string | null>(null);
  const [randomGridIds, setRandomGridIds] = useState<number[] | null>(null);
  const [vlcTrayIsRandom, setVlcTrayIsRandom] = useState(false);
  const [vlcGridSlots, setVlcGridSlots] = useState<VlcTraySlotState[]>([]);
  const [vlcGridSkipIntro, setVlcGridSkipIntro] = useState(true);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(() => (isAppleMobile ? 24 : 25));
  const [sortField, setSortField] = useState<SortField>('accessCount');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  // All movies cached in browser memory (loaded once on initial mount)
  const [allMovies, setAllMovies] = useState<Movie[]>([]);
  const [searchPresets, setSearchPresets] = useState<SearchPreset[]>([]);
  const [vlcScenarios, setVlcScenarios] = useState<VlcScenario[]>([]);
  const [scenarioMenuOpen, setScenarioMenuOpen] = useState(false);
  const [scenarioSearchQuery, setScenarioSearchQuery] = useState('');
  const [scenarioSelectedTag, setScenarioSelectedTag] = useState('');
  const [scenarioSortMode, setScenarioSortMode] = useState<VlcScenarioSortMode>('order');
  const [scenarioLastUsedMap, setScenarioLastUsedMap] = useState<Record<string, number>>(() =>
    readScenarioLastUsedMap(),
  );
  const [scenarioPinBusyId, setScenarioPinBusyId] = useState<string | null>(null);
  const scenarioMenuRef = useRef<HTMLDivElement>(null);
  const scenarioSearchInputRef = useRef<HTMLInputElement>(null);
  const [adminInitialTab, setAdminInitialTab] = useState<AdminTab>('movie-ingest');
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

  // Load saved 6-window VLC scenarios from backend
  useEffect(() => {
    let active = true;
    adminApi
      .getVlcScenarios()
      .then((items) => {
        if (active && Array.isArray(items)) {
          setVlcScenarios(items.map(normalizeScenario));
        }
      })
      .catch(() => {
        // Scenarios are optional
      });
    return () => {
      active = false;
    };
  }, []);

  // Close scenario dropdown on outside click or Escape & focus search box on open
  useEffect(() => {
    if (!scenarioMenuOpen) {
      return;
    }
    const focusTimer = window.setTimeout(() => {
      scenarioSearchInputRef.current?.focus();
    }, 0);
    const handleClickOutside = (e: MouseEvent) => {
      if (scenarioMenuRef.current && !scenarioMenuRef.current.contains(e.target as Node)) {
        setScenarioMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setScenarioMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [scenarioMenuOpen]);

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

  const activeScenario = useMemo(
    () => (activeScenarioId ? vlcScenarios.find((s) => s.id === activeScenarioId) ?? null : null),
    [activeScenarioId, vlcScenarios],
  );

  const scenarioTagSummary = useMemo(
    () => collectDistinctScenarioTags(vlcScenarios),
    [vlcScenarios],
  );

  const effectiveScenarioTag = useMemo(
    () =>
      scenarioTagSummary.some((item) => item.tag === scenarioSelectedTag)
        ? scenarioSelectedTag
        : '',
    [scenarioSelectedTag, scenarioTagSummary],
  );

  const movieLookup = useMemo(
    () => ({
      byId: new Map(allMovies.map((m) => [m.id, m])),
      byUid: new Map(allMovies.map((m) => [m.uid, m])),
    }),
    [allMovies],
  );

  const visibleHeaderScenarios = useMemo(
    () =>
      filterAndSortScenarios(vlcScenarios, {
        selectedTag: effectiveScenarioTag,
        query: scenarioSearchQuery,
        sortMode: scenarioSortMode,
        lastUsedMap: scenarioLastUsedMap,
        getExtraSearchText: (scenario) =>
          scenario.slots
            .map((slot) => {
              const m = movieLookup.byId.get(slot.movieId) ?? movieLookup.byUid.get(slot.uid);
              return m ? `${m.title} ${m.keywords ?? ''}` : '';
            })
            .join(' '),
      }),
    [
      effectiveScenarioTag,
      movieLookup,
      scenarioLastUsedMap,
      scenarioSearchQuery,
      scenarioSortMode,
      vlcScenarios,
    ],
  );

  const scenarioMovies = useMemo(() => {
    if (!activeScenario) {
      return [];
    }
    const byId = new Map(allMovies.map((m) => [m.id, m]));
    const byUid = new Map(allMovies.map((m) => [m.uid, m]));
    const seen = new Set<number>();
    const list: Movie[] = [];
    for (const slot of activeScenario.slots) {
      const m = byId.get(slot.movieId) ?? byUid.get(slot.uid);
      if (m && !seen.has(m.id)) {
        seen.add(m.id);
        list.push(m);
      }
    }
    return list;
  }, [activeScenario, allMovies]);

  const pickupMovies = useMemo(
    () =>
      pickupActive
        ? pickDailyMovies(allMovies, pickupDateKey, DAILY_PICKUP_COUNT, pickupReroll)
        : [],
    [allMovies, pickupActive, pickupDateKey, pickupReroll],
  );

  const randomGridMovies = useMemo(() => {
    if (!randomGridIds || randomGridIds.length === 0) {
      return [];
    }
    const byId = new Map(allMovies.map((m) => [m.id, m]));
    return randomGridIds.map((id) => byId.get(id)).filter((m): m is Movie => Boolean(m));
  }, [allMovies, randomGridIds]);

  const isRandomGridView = randomGridIds !== null && randomGridMovies.length > 0;
  const activeMovies = activeScenario
    ? scenarioMovies
    : isRandomGridView
      ? randomGridMovies
      : pickupActive
        ? pickupMovies
        : filteredMovies;
  const isSpecialList = activeScenario !== null || isRandomGridView || pickupActive;
  const totalElements = activeMovies.length;
  const totalPages = isSpecialList ? (totalElements > 0 ? 1 : 0) : Math.ceil(totalElements / pageSize);
  const safePage = totalPages > 0 ? Math.min(page, totalPages - 1) : 0;
  const pagedMovies = useMemo(() => {
    if (isSpecialList) {
      return activeMovies;
    }
    const start = safePage * pageSize;
    return activeMovies.slice(start, start + pageSize);
  }, [activeMovies, isSpecialList, pageSize, safePage]);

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

  const resolvedVlcTraySlots = useMemo<ResolvedVlcTraySlot[]>(() => {
    if (vlcGridSlots.length === 0) {
      return [];
    }
    const byId = new Map(allMovies.map((m) => [m.id, m]));
    const result: ResolvedVlcTraySlot[] = [];
    for (const slot of vlcGridSlots) {
      const movie = byId.get(slot.movieId);
      if (movie) {
        result.push({
          key: slot.key,
          movie,
          startTimeSeconds: slot.startTimeSeconds,
        });
      }
    }
    return result;
  }, [allMovies, vlcGridSlots]);

  const vlcGridIds = useMemo(
    () => resolvedVlcTraySlots.map((s) => s.movie.id),
    [resolvedVlcTraySlots],
  );

  const vlcGridMovies = useMemo(() => {
    const seen = new Set<number>();
    const list: Movie[] = [];
    for (const slot of resolvedVlcTraySlots) {
      if (!seen.has(slot.movie.id)) {
        seen.add(slot.movie.id);
        list.push(slot.movie);
      }
    }
    return list;
  }, [resolvedVlcTraySlots]);

  const handleToggleVlcGridMovie = useCallback(
    (movie: Movie) => {
      if (!movie.path) {
        showToast('error', '動画パスが設定されていないため 6 枠に追加できません。');
        return;
      }
      if (vlcGridSlots.some((s) => s.movieId === movie.id)) {
        setVlcGridSlots((prev) => prev.filter((s) => s.movieId !== movie.id));
        return;
      }
      if (vlcGridSlots.length >= MAX_VLC_GRID_SLOTS) {
        showToast('error', '6 枠すべて埋まっています。トレイから枠を空けてから追加してください。');
        return;
      }
      setVlcTrayIsRandom(false);
      setVlcGridSlots((prev) => [
        ...prev,
        { key: nextTraySlotKey(), movieId: movie.id, startTimeSeconds: null },
      ]);
    },
    [showToast, vlcGridSlots],
  );

  const handleRemoveVlcGridSlot = useCallback((slotIndex: number) => {
    setVlcGridSlots((prev) => prev.filter((_, idx) => idx !== slotIndex));
  }, []);

  const handleMoveVlcGridSlot = useCallback((fromIndex: number, toIndex: number) => {
    setVlcGridSlots((prev) => {
      if (fromIndex < 0 || fromIndex >= prev.length || toIndex < 0 || toIndex >= prev.length) {
        return prev;
      }
      const next = [...prev];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }, []);

  const incrementUniqueMoviesAccess = useCallback(
    (movies: readonly Movie[]) => {
      const uniqueUids = Array.from(new Set(movies.map((m) => m.uid)));
      if (uniqueUids.length === 0) {
        return;
      }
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
    },
    [showToast],
  );

  const loadPlayHistory = useCallback(async () => {
    setPlayHistoryLoading(true);
    setPlayHistoryError(null);
    try {
      const items = await movieApi.getPlayHistory();
      setPlayHistory(items);
    } catch (err) {
      setPlayHistoryError(
        err instanceof ApiError ? err.message : '再生履歴の取得に失敗しました。',
      );
    } finally {
      setPlayHistoryLoading(false);
    }
  }, []);

  const recordPlayHistory = useCallback(
    (uids: string[], source: PlayHistorySource) => {
      const unique = Array.from(new Set(uids.filter((u) => u.trim().length > 0)));
      if (unique.length === 0) {
        return;
      }
      void movieApi
        .recordPlayHistory(unique, source)
        .then(() => {
          if (historyActive) {
            void loadPlayHistory();
          }
        })
        .catch(() => {
          // History recording is best-effort and never blocks playback
        });
    },
    [historyActive, loadPlayHistory],
  );

  const handleDeletePlayHistoryEntry = useCallback(
    async (historyId: number) => {
      try {
        await movieApi.deletePlayHistoryItem(historyId);
        setPlayHistory((prev) => prev.filter((item) => item.historyId !== historyId));
      } catch (err) {
        showToast(
          'error',
          err instanceof ApiError ? err.message : '履歴の削除に失敗しました。',
        );
      }
    },
    [showToast],
  );

  const handleClearPlayHistory = useCallback(async () => {
    try {
      await movieApi.clearPlayHistory();
      setPlayHistory([]);
      showToast('success', '再生履歴をすべて削除しました。');
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError ? err.message : '履歴の全削除に失敗しました。',
      );
    }
  }, [showToast]);

  const handleTogglePlayHistory = useCallback(() => {
    setPickupActive(false);
    setActiveScenarioId(null);
    setRandomGridIds(null);
    setSelectedMovieId(null);
    setPage(0);
    setHistoryActive((prev) => {
      const next = !prev;
      if (next) {
        void loadPlayHistory();
      }
      return next;
    });
  }, [loadPlayHistory]);

  const handleLaunchVlcGridTray = useCallback(() => {
    const entries: VlcGridEntry[] = [];
    const launchedMovies: Movie[] = [];
    for (const slot of resolvedVlcTraySlots) {
      const movie = slot.movie;
      if (!movie.path || movie.path.trim().length === 0) {
        continue;
      }
      launchedMovies.push(movie);
      const startTimeSeconds =
        slot.startTimeSeconds !== null
          ? slot.startTimeSeconds
          : vlcGridSkipIntro && movie.duration != null && movie.duration >= 60
            ? Math.floor(movie.duration * 0.2)
            : 0;
      entries.push(
        startTimeSeconds > 0
          ? { filePath: movie.path, startTimeSeconds }
          : { filePath: movie.path },
      );
    }

    if (entries.length === 0) {
      showToast('error', '再生できる動画が選択されていません。');
      return;
    }
    window.location.href = buildVlcGridLaunchUrl(entries);
    const historySource: PlayHistorySource = vlcTrayIsRandom
      ? 'random'
      : activeScenarioId
        ? 'scenario'
        : 'grid';
    recordPlayHistory(
      launchedMovies.map((m) => m.uid),
      historySource,
    );
    if (vlcTrayIsRandom) {
      showToast(
        'success',
        `ランダム ${entries.length} 画面 VLC を起動しました（再生数カウントなし）`,
      );
    } else {
      showToast(
        'success',
        `6画面 VLC 起動リクエストを送信しました（${entries.length} 枠 / 重複除き +1）`,
      );
      incrementUniqueMoviesAccess(launchedMovies);
    }
  }, [
    activeScenarioId,
    incrementUniqueMoviesAccess,
    recordPlayHistory,
    resolvedVlcTraySlots,
    showToast,
    vlcGridSkipIntro,
    vlcTrayIsRandom,
  ]);

  const handleSelectScenarioInView = useCallback(
    (scenario: VlcScenario) => {
      const byId = new Map(allMovies.map((m) => [m.id, m]));
      const byUid = new Map(allMovies.map((m) => [m.uid, m]));
      const nextSlots: VlcTraySlotState[] = [];
      for (const slot of scenario.slots.slice(0, MAX_VLC_GRID_SLOTS)) {
        const movie = byId.get(slot.movieId) ?? byUid.get(slot.uid);
        if (!movie || !movie.path || movie.path.trim().length === 0) {
          continue;
        }
        nextSlots.push({
          key: nextTraySlotKey(),
          movieId: movie.id,
          startTimeSeconds: slot.startTimeSeconds,
        });
      }

      if (nextSlots.length === 0) {
        showToast(
          'error',
          `シナリオ「${scenario.name}」の再生可能な動画が見つかりませんでした。`,
        );
        return;
      }

      setPickupActive(false);
      setHistoryActive(false);
      setRandomGridIds(null);
      setActiveScenarioId(scenario.id);
      setSelectedMovieId(null);
      setPage(0);
      setVlcTrayIsRandom(false);
      setVlcGridSlots(nextSlots);
      setScenarioLastUsedMap((prev) => recordScenarioUsed(prev, scenario.id));
      setScenarioMenuOpen(false);
      showToast(
        'success',
        `シナリオ「${scenario.name}」（${nextSlots.length} 枠）を表示＆6枠トレイにセットしました。`,
      );
    },
    [allMovies, showToast],
  );

  const handlePlayVlcScenario = useCallback(
    (scenario: VlcScenario) => {
      const byId = new Map(allMovies.map((m) => [m.id, m]));
      const byUid = new Map(allMovies.map((m) => [m.uid, m]));

      const entries: VlcGridEntry[] = [];
      const resolvedMovies: Movie[] = [];
      for (const slot of scenario.slots) {
        const movie = byId.get(slot.movieId) ?? byUid.get(slot.uid);
        if (!movie || !movie.path || movie.path.trim().length === 0) {
          continue;
        }
        resolvedMovies.push(movie);
        entries.push(
          slot.startTimeSeconds > 0
            ? { filePath: movie.path, startTimeSeconds: slot.startTimeSeconds }
            : { filePath: movie.path },
        );
      }

      if (entries.length === 0) {
        showToast(
          'error',
          `シナリオ「${scenario.name}」の再生可能な動画が見つかりませんでした。`,
        );
        return;
      }

      window.location.href = buildVlcGridLaunchUrl(entries);
      setScenarioLastUsedMap((prev) => recordScenarioUsed(prev, scenario.id));
      recordPlayHistory(
        resolvedMovies.map((m) => m.uid),
        'scenario',
      );
      showToast(
        'success',
        `シナリオ「${scenario.name}」を起動しました（${entries.length} 枠 / 重複除き +1）`,
      );
      incrementUniqueMoviesAccess(resolvedMovies);
    },
    [allMovies, incrementUniqueMoviesAccess, recordPlayHistory, showToast],
  );

  const handleSaveTrayAsScenario = useCallback(
    async (name: string): Promise<boolean> => {
      const slots: VlcScenarioSlot[] = [];
      for (const slot of resolvedVlcTraySlots.slice(0, MAX_VLC_GRID_SLOTS)) {
        const movie = slot.movie;
        if (!movie.path || movie.path.trim().length === 0) {
          continue;
        }
        const startTimeSeconds =
          slot.startTimeSeconds !== null
            ? slot.startTimeSeconds
            : vlcGridSkipIntro && movie.duration != null && movie.duration >= 60
              ? Math.floor(movie.duration * 0.2)
              : 0;
        slots.push({
          movieId: movie.id,
          uid: movie.uid,
          startTimeSeconds,
        });
      }
      if (slots.length === 0) {
        showToast('error', '保存できる動画がトレイにありません。');
        return false;
      }
      const nextScenario: VlcScenario = {
        id: '',
        name,
        description: '',
        tags: [],
        pinned: false,
        slots,
      };
      try {
        const saved = await adminApi.updateVlcScenarios([...vlcScenarios, nextScenario]);
        setVlcScenarios(saved.map(normalizeScenario));
        showToast('success', `シナリオ「${name}」を登録しました（管理画面で開始時間の微調整もできます）。`);
        return true;
      } catch (err) {
        showToast(
          'error',
          err instanceof ApiError ? err.message : 'シナリオの保存に失敗しました。',
        );
        return false;
      }
    },
    [resolvedVlcTraySlots, showToast, vlcGridSkipIntro, vlcScenarios],
  );

  const handleToggleScenarioPin = useCallback(
    async (scenario: VlcScenario) => {
      if (scenarioPinBusyId !== null) {
        return;
      }
      const nextPinned = !scenario.pinned;
      const nextList = vlcScenarios.map((item) =>
        item.id === scenario.id ? { ...item, pinned: nextPinned } : item,
      );
      setScenarioPinBusyId(scenario.id);
      try {
        const saved = await adminApi.updateVlcScenarios(nextList);
        setVlcScenarios(saved.map(normalizeScenario));
        showToast(
          'success',
          nextPinned
            ? `シナリオ「${scenario.name}」をピン留めしました。`
            : `シナリオ「${scenario.name}」のピン留めを解除しました。`,
        );
      } catch (err) {
        showToast(
          'error',
          err instanceof ApiError ? err.message : 'ピン留めの更新に失敗しました。',
        );
      } finally {
        setScenarioPinBusyId(null);
      }
    },
    [scenarioPinBusyId, showToast, vlcScenarios],
  );

  const handleCloseAllVlc = useCallback(() => {
    window.location.href = buildVlcCloseAllUrl();
  }, []);

  const handleSelectRandomVlcGrid = useCallback(() => {
    const candidates = allMovies.filter((m) => Boolean(m.path && m.path.trim().length > 0));
    const picked = pickRandomMovies(candidates, MAX_VLC_GRID_SLOTS);
    if (picked.length === 0) {
      showToast('error', '再生できる動画が一覧にありません。');
      return;
    }
    setFilters(INITIAL_FILTER_STATE);
    setPickupActive(false);
    setHistoryActive(false);
    setActiveScenarioId(null);
    setSelectedMovieId(null);
    setPage(0);
    setRandomGridIds(picked.map((m) => m.id));
    setVlcTrayIsRandom(true);
    setVlcGridSlots(
      picked.map((m) => ({
        key: nextTraySlotKey(),
        movieId: m.id,
        startTimeSeconds: null,
      })),
    );
    showToast(
      'success',
      `全動画からランダム ${picked.length} 本を表示＆6枠トレイにセットしました（起動時はカウントなし）`,
    );
  }, [allMovies, showToast]);

  const handleToggleDailyPickup = () => {
    const todayKey = formatLocalDateKey();
    setPickupDateKey(todayKey);
    setHistoryActive(false);
    setActiveScenarioId(null);
    setRandomGridIds(null);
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
    recordPlayHistory([movie.uid], 'vlc');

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
  const isVlcTrayVisible = showVlc && section === 'videos' && resolvedVlcTraySlots.length > 0;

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
                setHistoryActive(false);
                setActiveScenarioId(null);
                setRandomGridIds(null);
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
                        ? historyActive
                          ? `再生履歴 ${playHistory.length} 件表示`
                          : activeScenario
                            ? `シナリオ「${activeScenario.name}」 ${totalElements.toLocaleString()} 件表示`
                            : isRandomGridView
                              ? `ランダム 6 画面 ${totalElements.toLocaleString()} 件表示`
                              : pickupActive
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
                  setHistoryActive(false);
                  setActiveScenarioId(null);
                  setRandomGridIds(null);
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
                  <>
                    <button
                      type="button"
                      disabled={!initialized || allMovies.length === 0}
                      onClick={handleSelectRandomVlcGrid}
                      title="検索条件をクリアし、全動画からランダムに 6 本選んで一覧表示＆6枠トレイにセット（起動時はカウントなし）"
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                        isRandomGridView
                          ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                    >
                      <Shuffle className="h-3.5 w-3.5" />
                      ランダム 6 画面
                    </button>

                    <div ref={scenarioMenuRef} className="relative">
                      <button
                        type="button"
                        disabled={!initialized}
                        onClick={() => setScenarioMenuOpen((prev) => !prev)}
                        title="登録済みシナリオを選んで一覧表示＆6枠トレイにセット"
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                          scenarioMenuOpen || activeScenario !== null
                            ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                        }`}
                      >
                        <Clapperboard className="h-3.5 w-3.5" />
                        シナリオ
                        {vlcScenarios.length > 0 && (
                          <span className="rounded-full bg-indigo-100 px-1.5 font-mono text-[10px] font-bold text-indigo-700">
                            {vlcScenarios.length}
                          </span>
                        )}
                        <ChevronDown className="h-3 w-3" />
                      </button>

                      {scenarioMenuOpen && (
                        <div className="anim-modal-panel absolute right-0 z-40 mt-1.5 w-96 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                          <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2.5">
                            <span className="text-xs font-bold text-slate-800">
                              6 画面シナリオ一覧
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setScenarioMenuOpen(false);
                                setAdminInitialTab('vlc-scenarios');
                                navigateSection('admin');
                              }}
                              className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800"
                            >
                              管理・編集 →
                            </button>
                          </div>

                          {vlcScenarios.length === 0 ? (
                            <div className="px-4 py-6 text-center text-xs text-slate-500">
                              <p>登録済みのシナリオはまだありません。</p>
                              <button
                                type="button"
                                onClick={() => {
                                  setScenarioMenuOpen(false);
                                  setAdminInitialTab('vlc-scenarios');
                                  navigateSection('admin');
                                }}
                                className="mt-2 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                              >
                                管理画面で作成する
                              </button>
                            </div>
                          ) : (
                            <>
                              {/* Search, Sort & Tag Filter Toolbar */}
                              <div className="space-y-2 border-b border-slate-100 bg-slate-50/80 px-3 py-2">
                                <div className="relative">
                                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                                  <input
                                    ref={scenarioSearchInputRef}
                                    type="text"
                                    value={scenarioSearchQuery}
                                    onChange={(e) => setScenarioSearchQuery(e.target.value)}
                                    placeholder="シナリオ名・タグ・動画タイトルで検索..."
                                    aria-label="シナリオを検索"
                                    className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-7 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                                  />
                                  {scenarioSearchQuery && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setScenarioSearchQuery('');
                                        scenarioSearchInputRef.current?.focus();
                                      }}
                                      aria-label="検索をクリア"
                                      className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  )}
                                </div>

                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-semibold text-slate-500">
                                    並び替え（★優先）
                                    {(scenarioSearchQuery.trim() || effectiveScenarioTag) && (
                                      <span className="ml-1.5 font-mono text-indigo-600">
                                        {visibleHeaderScenarios.length}/{vlcScenarios.length}件
                                      </span>
                                    )}
                                  </span>
                                  <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
                                    {(
                                      [
                                        ['order', '登録順'],
                                        ['name', '名前順'],
                                        ['recent', '最近順'],
                                      ] as const
                                    ).map(([mode, label]) => (
                                      <button
                                        key={mode}
                                        type="button"
                                        onClick={() => setScenarioSortMode(mode)}
                                        className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                                          scenarioSortMode === mode
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-slate-600 hover:bg-slate-100'
                                        }`}
                                      >
                                        {label}
                                      </button>
                                    ))}
                                  </div>
                                </div>

                                {scenarioTagSummary.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1">
                                    <Tag className="h-3 w-3 shrink-0 text-slate-400" />
                                    <button
                                      type="button"
                                      onClick={() => setScenarioSelectedTag('')}
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                                        effectiveScenarioTag === ''
                                          ? 'bg-indigo-600 text-white'
                                          : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                                      }`}
                                    >
                                      すべて ({vlcScenarios.length})
                                    </button>
                                    {scenarioTagSummary.map(({ tag, count }) => (
                                      <button
                                        key={tag}
                                        type="button"
                                        onClick={() =>
                                          setScenarioSelectedTag((prev) =>
                                            prev === tag ? '' : tag,
                                          )
                                        }
                                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold transition ${
                                          effectiveScenarioTag === tag
                                            ? 'bg-indigo-600 text-white'
                                            : 'border border-slate-200 bg-white text-slate-600 hover:border-indigo-300 hover:text-indigo-700'
                                        }`}
                                      >
                                        {tag} ({count})
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
                                {visibleHeaderScenarios.length === 0 ? (
                                  <div className="space-y-2 px-4 py-6 text-center text-xs text-slate-500">
                                    <p>条件に一致するシナリオがありません。</p>
                                    {(scenarioSearchQuery.trim() || effectiveScenarioTag) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setScenarioSearchQuery('');
                                          setScenarioSelectedTag('');
                                          scenarioSearchInputRef.current?.focus();
                                        }}
                                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                                      >
                                        絞り込みを解除
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  visibleHeaderScenarios.map((scenario) => {
                                    const isCurrent = activeScenarioId === scenario.id;
                                    const isPinBusy = scenarioPinBusyId === scenario.id;
                                    return (
                                      <div
                                        key={scenario.id}
                                        className={`flex items-start gap-1.5 px-2.5 py-2 transition ${
                                          isCurrent ? 'bg-indigo-50' : 'hover:bg-indigo-50/70'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          disabled={scenarioPinBusyId !== null}
                                          onClick={() => void handleToggleScenarioPin(scenario)}
                                          title={
                                            scenario.pinned
                                              ? 'ピン留めを解除'
                                              : 'お気に入りピン留め（常に先頭表示）'
                                          }
                                          aria-label={
                                            scenario.pinned
                                              ? `${scenario.name} のピン留めを解除`
                                              : `${scenario.name} をピン留め`
                                          }
                                          className={`mt-0.5 shrink-0 rounded-md p-1 transition disabled:opacity-40 ${
                                            scenario.pinned
                                              ? 'text-amber-500 hover:bg-amber-50'
                                              : 'text-slate-300 hover:bg-slate-100 hover:text-amber-500'
                                          }`}
                                        >
                                          <Star
                                            className={`h-3.5 w-3.5 ${
                                              scenario.pinned ? 'fill-amber-400' : ''
                                            } ${isPinBusy ? 'animate-pulse' : ''}`}
                                          />
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => handleSelectScenarioInView(scenario)}
                                          className="flex min-w-0 flex-1 items-start justify-between gap-2 text-left"
                                        >
                                          <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                              <span className="truncate text-xs font-bold text-slate-900">
                                                {scenario.name}
                                              </span>
                                              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-slate-600">
                                                {scenario.slots.length}枠
                                              </span>
                                            </div>
                                            {scenario.tags.length > 0 && (
                                              <div className="mt-1 flex flex-wrap gap-1">
                                                {scenario.tags.map((tag) => (
                                                  <span
                                                    key={tag}
                                                    className="rounded bg-indigo-50 px-1.5 py-0.2 text-[9px] font-semibold text-indigo-700"
                                                  >
                                                    #{tag}
                                                  </span>
                                                ))}
                                              </div>
                                            )}
                                            {scenario.description && (
                                              <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                                {scenario.description}
                                              </p>
                                            )}
                                            <p className="mt-1 truncate font-mono text-[10px] text-indigo-600">
                                              {scenario.slots
                                                .map(
                                                  (s, idx) =>
                                                    `#${idx + 1} ${formatScenarioTime(s.startTimeSeconds)}`,
                                                )
                                                .join(' / ')}
                                            </p>
                                          </div>
                                          <span
                                            className={`mt-0.5 inline-flex shrink-0 items-center gap-0.5 rounded-md px-2 py-1 text-[10px] font-semibold ${
                                              isCurrent
                                                ? 'bg-indigo-600 text-white'
                                                : 'border border-indigo-200 bg-indigo-50 text-indigo-700'
                                            }`}
                                          >
                                            {isCurrent ? '選択中' : '表示'}
                                          </span>
                                        </button>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </>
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

                <button
                  type="button"
                  disabled={!initialized}
                  onClick={handleTogglePlayHistory}
                  title="直近 100 件の再生履歴を表示します（全端末共通）"
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                    historyActive
                      ? 'border-indigo-600 bg-indigo-600 font-semibold text-white shadow-xs hover:bg-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <History className="h-3.5 w-3.5" />
                  履歴
                </button>

                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('table');
                      setHistoryActive(false);
                      setSelectedMovieId(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                      viewMode === 'table' && selectedMovie === null && !historyActive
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
                      setHistoryActive(false);
                      setSelectedMovieId(null);
                    }}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                      viewMode === 'card' && selectedMovie === null && !historyActive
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
              onClick={() => {
                setAdminInitialTab('movie-ingest');
                navigateSection('admin');
              }}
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
              allMovies={allMovies}
              trayMovies={vlcGridMovies}
              traySkipIntro={vlcGridSkipIntro}
              vlcScenarios={vlcScenarios}
              scenarioLastUsedMap={scenarioLastUsedMap}
              initialTab={adminInitialTab}
              onBackToVideos={() => navigateSection('videos')}
              onNotify={showToast}
              onRefreshMovies={() => void loadAllMovies(false)}
              onSearchPresetsUpdated={(next) => setSearchPresets(next)}
              onVlcScenariosUpdated={(next) => setVlcScenarios(next.map(normalizeScenario))}
              onPlayVlcScenario={handlePlayVlcScenario}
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
            onRecordPlayHistory={recordPlayHistory}
            onEditMovie={(movie) => {
              setModalError(null);
              setModalFieldErrors([]);
              setEditTarget(movie);
            }}
          />
        ) : historyActive ? (
          <PlayHistoryView
            items={playHistory}
            loading={playHistoryLoading}
            error={playHistoryError}
            allMoviesById={movieLookup.byId}
            busyUid={busyUid}
            vlcGridMovieIds={vlcGridIds}
            onRefresh={() => void loadPlayHistory()}
            onSelectMovie={(movieId) => setSelectedMovieId(movieId)}
            onPlayVlc={(movie) => void handlePlayVideo(movie, true)}
            onToggleVlcGridMovie={handleToggleVlcGridMovie}
            onDeleteEntry={(historyId) => void handleDeletePlayHistoryEntry(historyId)}
            onClearAll={() => void handleClearPlayHistory()}
            onClose={() => setHistoryActive(false)}
          />
        ) : (
          <>
            {activeScenario ? (
              <div className="anim-view-enter flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-300 bg-indigo-50/60 px-4 py-3.5 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                    <Clapperboard className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        シナリオ: {activeScenario.name}
                      </h2>
                      <span className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700">
                        {activeScenario.slots.length} 枠セット済み
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {activeScenario.description
                        ? `${activeScenario.description} — `
                        : ''}
                      画面下の 6 枠トレイから指定時刻で「6画面 VLC 起動」できます。
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLaunchVlcGridTray}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    6画面 VLC 起動
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminInitialTab('vlc-scenarios');
                      navigateSection('admin');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
                  >
                    管理画面で編集
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveScenarioId(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    通常一覧に戻る
                  </button>
                </div>
              </div>
            ) : isRandomGridView ? (
              <div className="anim-view-enter flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-300 bg-indigo-50/60 px-4 py-3.5 shadow-xs">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                    <Shuffle className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-bold text-slate-900">
                        ランダム 6 画面ピックアップ（{randomGridMovies.length} 本）
                      </h2>
                      <span className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
                        起動時カウントなし
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      画面下の 6 枠トレイにセット済みです。確認してから「6画面 VLC 起動」や「別の 6 本を引き直す」ができます。
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLaunchVlcGridTray}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                    6画面 VLC 起動
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectRandomVlcGrid}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    別の 6 本を引き直す
                  </button>
                  <button
                    type="button"
                    onClick={() => setRandomGridIds(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    通常一覧に戻る
                  </button>
                </div>
              </div>
            ) : pickupActive ? (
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

            {(loadError || (!isSpecialList && rangeError)) && (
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
            ) : totalElements === 0 && (isSpecialList || !rangeError) ? (
              <div className="rounded-xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500">
                条件に一致する動画が見つかりませんでした。検索条件を変更してお試しください。
              </div>
            ) : totalElements > 0 ? (
              <>
                {!isSpecialList && (
                  <Pagination
                    page={safePage}
                    size={pageSize}
                    totalElements={totalElements}
                    totalPages={totalPages}
                    loading={loading}
                    onPageChange={setPage}
                  />
                )}

                <div className={!isSpecialList && isFilteringStale ? 'opacity-70 transition-opacity' : ''}>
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
                        activeScenario
                          ? `scenario-${activeScenario.id}`
                          : isRandomGridView
                            ? `random-${randomGridIds?.join('-') ?? ''}`
                            : pickupActive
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

                {!isSpecialList && (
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
          slots={resolvedVlcTraySlots}
          skipIntro={vlcGridSkipIntro}
          skipAccessCount={vlcTrayIsRandom}
          onToggleSkipIntro={() => setVlcGridSkipIntro((prev) => !prev)}
          onSelectMovie={(movie) => setSelectedMovieId(movie.id)}
          onRemoveSlot={handleRemoveVlcGridSlot}
          onMoveSlot={handleMoveVlcGridSlot}
          onClearAll={() => {
            setVlcGridSlots([]);
            setVlcTrayIsRandom(false);
          }}
          onLaunchGrid={handleLaunchVlcGridTray}
          onCloseAllVlc={handleCloseAllVlc}
          onSaveAsScenario={handleSaveTrayAsScenario}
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
