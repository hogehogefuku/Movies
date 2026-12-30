import {
  AlertCircle,
  BookOpen,
  FolderOpen,
  ImageOff,
  LayoutGrid,
  Loader2,
  RefreshCw,
  Search,
  Star,
  Table as TableIcon,
  User,
  X,
} from 'lucide-react';
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from 'react';
import { ApiError } from '../api/movieApi';
import { buildPictureFileUrl, pictureApi } from '../api/pictureApi';
import type { SortDirection } from '../types/movie';
import type { Picture, PictureSortField, PictureStatsRequest } from '../types/picture';
import type { UiAnimationLevel } from '../types/theme';
import { getAccessTier, isAppleMobileDevice, splitKeywords, type AccessTier } from '../utils/format';
import { parseSearchQuery } from '../utils/movieFilter';
import { Pagination } from './Pagination';
import { PictureDetailView } from './PictureDetailView';
import { PictureGalleryView } from './PictureGalleryView';

const UNSET_AUTHOR_FILTER = '\u0000__UNSET__';

const CARD_TIER_CLASS: Record<AccessTier, string> = {
  gold: 'border-amber-400 bg-gradient-to-br from-yellow-100 via-amber-100 to-yellow-200/90 hover:border-amber-500',
  silver:
    'border-slate-400 bg-gradient-to-br from-slate-100 via-slate-200 to-slate-300/85 hover:border-slate-500',
  bronze:
    'border-orange-300 bg-gradient-to-br from-[#f8e4d4] via-[#f2d3ba] to-[#e6bc9c] hover:border-orange-400',
  none: 'border-slate-200 bg-white hover:border-slate-300',
};

const ROW_TIER_CLASS: Record<AccessTier, string> = {
  gold: 'bg-[#fef0a8]/80 hover:bg-[#fde68a]/90',
  silver: 'bg-slate-200/80 hover:bg-slate-300/75',
  bronze: 'bg-[#f2d4bc]/80 hover:bg-[#eac1a1]/90',
  none: 'bg-white hover:bg-indigo-50/50',
};

const PICTURE_SORT_OPTIONS: {
  label: string;
  field: PictureSortField;
  direction: SortDirection;
}[] = [
  { label: 'アクセス数（多い順）', field: 'accessCount', direction: 'desc' },
  { label: 'お気に入り度（高い順）', field: 'favoriteLevel', direction: 'desc' },
  { label: '作成日（新しい順）', field: 'createdate', direction: 'desc' },
  { label: '作者名（昇順）', field: 'author', direction: 'asc' },
  { label: 'タイトル（昇順）', field: 'title', direction: 'asc' },
  { label: 'ページ数（多い順）', field: 'pageCount', direction: 'desc' },
  { label: 'ID（新しい順）', field: 'id', direction: 'desc' },
];

interface PictureCatalogViewProps {
  folderPath: string;
  animationLevel?: UiAnimationLevel;
  onNavigateFolderPath: (nextPath: string) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export function PictureCatalogView({
  folderPath,
  animationLevel = 'subtle',
  onNavigateFolderPath,
  onNotify,
}: PictureCatalogViewProps) {
  const [browseMode, setBrowseMode] = useState<'catalog' | 'folder'>(
    folderPath ? 'folder' : 'catalog',
  );
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [allPictures, setAllPictures] = useState<Picture[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingStats, setSavingStats] = useState(false);

  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [selectedAuthor, setSelectedAuthor] = useState('');
  const [sortField, setSortField] = useState<PictureSortField>('accessCount');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const isAppleMobile = useMemo(() => isAppleMobileDevice(), []);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(() => (isAppleMobile ? 24 : 25));
  const [selectedPictureId, setSelectedPictureId] = useState<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const loadAllPictures = useCallback(
    async (showSuccessToast = false) => {
      setLoading(true);
      setLoadError(null);
      try {
        const items = await pictureApi.findAll();
        setAllPictures(items);
        setInitialized(true);
        if (showSuccessToast) {
          onNotify('success', `静止画 DB から全 ${items.length.toLocaleString()} 作品を再読込しました。`);
        }
      } catch (err) {
        setLoadError(
          err instanceof ApiError
            ? `${err.message} (${err.code})`
            : '静止画カタログの取得に失敗しました。',
        );
      } finally {
        setLoading(false);
      }
    },
    [onNotify],
  );

  useEffect(() => {
    void loadAllPictures(false);
  }, [loadAllPictures]);

  const distinctAuthors = useMemo(() => {
    const set = new Set<string>();
    for (const item of allPictures) {
      if (item.author && item.author.trim().length > 0) {
        set.add(item.author.trim());
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ja'));
  }, [allPictures]);

  const unsetAuthorCount = useMemo(
    () => allPictures.filter((item) => !item.author || item.author.trim().length === 0).length,
    [allPictures],
  );

  useEffect(() => {
    if (selectedAuthor === UNSET_AUTHOR_FILTER && unsetAuthorCount === 0) {
      setSelectedAuthor('');
    }
  }, [selectedAuthor, unsetAuthorCount]);

  const filteredPictures = useMemo(() => {
    const { includeGroups, excludeTerms } = parseSearchQuery(deferredQuery);
    const filtered = allPictures.filter((item) => {
      if (selectedAuthor === UNSET_AUTHOR_FILTER) {
        if ((item.author ?? '').trim().length > 0) {
          return false;
        }
      } else if (selectedAuthor && (item.author ?? '').trim() !== selectedAuthor) {
        return false;
      }
      if (includeGroups.length > 0 || excludeTerms.length > 0) {
        const titleLower = item.title.toLowerCase();
        const authorLower = (item.author ?? '').toLowerCase();
        const keywordsLower = (item.keywords ?? '').toLowerCase();
        const matches = (term: string) =>
          titleLower.includes(term) || authorLower.includes(term) || keywordsLower.includes(term);

        for (const group of includeGroups) {
          if (!group.some(matches)) {
            return false;
          }
        }
        for (const excluded of excludeTerms) {
          if (matches(excluded)) {
            return false;
          }
        }
      }
      return true;
    });

    const dir = sortDirection === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'id':
          cmp = a.id - b.id;
          break;
        case 'title':
          cmp = a.title.localeCompare(b.title, 'ja', { numeric: true });
          break;
        case 'author':
          cmp = (a.author ?? '\uffff').localeCompare(b.author ?? '\uffff', 'ja');
          break;
        case 'createdate':
          cmp = (a.createdate ?? '').localeCompare(b.createdate ?? '');
          break;
        case 'pageCount':
          cmp = a.pageCount - b.pageCount;
          break;
        case 'favoriteLevel':
          cmp = a.favoriteLevel - b.favoriteLevel;
          break;
        case 'accessCount':
          cmp = a.accessCount - b.accessCount;
          break;
      }
      return cmp !== 0 ? cmp * dir : b.id - a.id;
    });
  }, [allPictures, deferredQuery, selectedAuthor, sortField, sortDirection]);

  const totalElements = filteredPictures.length;
  const totalPages = Math.ceil(totalElements / pageSize);
  const safePage = totalPages > 0 ? Math.min(page, totalPages - 1) : 0;
  const pagedPictures = useMemo(() => {
    const start = safePage * pageSize;
    return filteredPictures.slice(start, start + pageSize);
  }, [filteredPictures, safePage, pageSize]);

  const selectedIndex = useMemo(
    () =>
      selectedPictureId === null
        ? -1
        : filteredPictures.findIndex((p) => p.id === selectedPictureId),
    [filteredPictures, selectedPictureId],
  );
  const selectedPicture = selectedIndex >= 0 ? filteredPictures[selectedIndex] : null;

  const replaceInCache = (updated: Picture) => {
    setAllPictures((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  };

  const handleSaveStats = async (
    uid: string,
    payload: PictureStatsRequest,
    successMsg = '保存しました。',
  ) => {
    setSavingStats(true);
    try {
      const updated = await pictureApi.upsertStats(uid, payload);
      replaceInCache(updated);
      onNotify('success', successMsg);
    } catch (err) {
      onNotify('error', err instanceof ApiError ? err.message : '更新に失敗しました。');
    } finally {
      setSavingStats(false);
    }
  };

  const handleIncrementAccess = async (uid: string) => {
    try {
      const updated = await pictureApi.incrementAccess(uid);
      replaceInCache(updated);
    } catch {
      // Ignore silent background access increment error
    }
  };

  if (browseMode === 'folder') {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => {
                setBrowseMode('catalog');
                onNavigateFolderPath('');
              }}
              className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <BookOpen className="h-3.5 w-3.5" />
              作品カタログ（DB）
            </button>
            <button
              type="button"
              onClick={() => setBrowseMode('folder')}
              className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-xs"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              フォルダ直接閲覧
            </button>
          </div>
        </div>

        <PictureGalleryView currentPath={folderPath} onNavigatePath={onNavigateFolderPath} />
      </div>
    );
  }

  if (selectedPicture) {
    return (
      <PictureDetailView
        picture={selectedPicture}
        savingStats={savingStats}
        hasPrev={selectedIndex > 0}
        hasNext={selectedIndex >= 0 && selectedIndex < filteredPictures.length - 1}
        onBack={() => setSelectedPictureId(null)}
        onPrev={() => {
          if (selectedIndex > 0) {
            setSelectedPictureId(filteredPictures[selectedIndex - 1].id);
          }
        }}
        onNext={() => {
          if (selectedIndex >= 0 && selectedIndex < filteredPictures.length - 1) {
            setSelectedPictureId(filteredPictures[selectedIndex + 1].id);
          }
        }}
        onSaveStats={handleSaveStats}
        onIncrementAccess={handleIncrementAccess}
      />
    );
  }

  const currentSortValue = `${sortField},${sortDirection}`;

  return (
    <div className="space-y-4">
      {/* Mode + Search Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setBrowseMode('catalog')}
              className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-xs"
            >
              <BookOpen className="h-3.5 w-3.5" />
              作品カタログ（DB: {allPictures.length} 件）
            </button>
            <button
              type="button"
              onClick={() => setBrowseMode('folder')}
              className="inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              フォルダ直接閲覧
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAllPictures(true)}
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
          </div>
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          {(distinctAuthors.length > 0 || unsetAuthorCount > 0) && (
            <select
              aria-label="作者名フィルタ"
              value={selectedAuthor}
              onChange={(e) => {
                setPage(0);
                setSelectedAuthor(e.target.value);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none lg:w-48"
            >
              <option value="">全作者 ({distinctAuthors.length})</option>
              {unsetAuthorCount > 0 && (
                <option value={UNSET_AUTHOR_FILTER}>作者未設定 ({unsetAuthorCount})</option>
              )}
              {distinctAuthors.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          )}

          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setPage(0);
                setQuery(e.target.value);
              }}
              placeholder="タイトル・作者名・キーワードを即時検索（例: A B / A|B / -除外）"
              className="w-full rounded-lg border border-slate-300 bg-slate-50 py-2 pr-9 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="検索をクリア"
                onClick={() => {
                  setPage(0);
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                className="absolute top-1/2 right-2 -translate-y-1/2 rounded-md p-1 text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="並び順"
              value={currentSortValue}
              onChange={(e) => {
                const [f, d] = e.target.value.split(',') as [PictureSortField, SortDirection];
                setPage(0);
                setSortField(f);
                setSortDirection(d);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              {PICTURE_SORT_OPTIONS.map((opt) => (
                <option key={`${opt.field},${opt.direction}`} value={`${opt.field},${opt.direction}`}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="表示件数"
              value={pageSize}
              onChange={(e) => {
                setPage(0);
                setPageSize(Number(e.target.value));
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 focus:border-indigo-500 focus:outline-none"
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
      </div>

      {loadError && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {loading && !initialized ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          静止画データを DB から読み込み中...
        </div>
      ) : allPictures.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-16 text-center">
          <p className="text-sm font-medium text-slate-700">
            まだ DB（picture_info）に静止画作品が登録されていません。
          </p>
          <p className="mt-2 font-mono text-xs text-slate-500">
            python C:\py\PictureDbRegister.py -ALL
          </p>
          <p className="mt-1 text-xs text-slate-500">
            を実行して登録するか、上の「フォルダ直接閲覧」から NAS フォルダをそのまま見ることができます。
          </p>
        </div>
      ) : totalElements === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500">
          条件に一致する静止画作品が見つかりませんでした。
        </div>
      ) : (
        <>
          <Pagination
            page={safePage}
            size={pageSize}
            totalElements={totalElements}
            totalPages={totalPages}
            loading={loading}
            onPageChange={setPage}
          />

          {viewMode === 'card' ? (
            <div
              className={`grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 ${
                isAppleMobile ? '' : 'lg:grid-cols-5'
              }`}
            >
              {pagedPictures.map((item, idx) => {
                const tier = getAccessTier(item.accessCount);
                const end = item.endPage ?? item.pageCount;
                const visiblePages = Math.max(0, end - (item.startPage || 1) + 1);
                const staggerDelay =
                  animationLevel === 'rich' ? Math.min(idx * 28, 420) : Math.min(idx * 16, 200);
                const handleTiltMove = (e: MouseEvent<HTMLButtonElement>) => {
                  if (animationLevel !== 'rich') {
                    return;
                  }
                  const el = e.currentTarget;
                  const rect = el.getBoundingClientRect();
                  if (rect.width <= 0 || rect.height <= 0) {
                    return;
                  }
                  const px = (e.clientX - rect.left) / rect.width;
                  const py = (e.clientY - rect.top) / rect.height;
                  el.dataset.tilting = 'true';
                  el.style.setProperty('--tilt-rx', `${((0.5 - py) * 10).toFixed(2)}deg`);
                  el.style.setProperty('--tilt-ry', `${((px - 0.5) * 12).toFixed(2)}deg`);
                  el.style.setProperty('--glare-x', `${(px * 100).toFixed(1)}%`);
                  el.style.setProperty('--glare-y', `${(py * 100).toFixed(1)}%`);
                };
                const handleTiltLeave = (e: MouseEvent<HTMLButtonElement>) => {
                  const el = e.currentTarget;
                  delete el.dataset.tilting;
                  el.style.removeProperty('--tilt-rx');
                  el.style.removeProperty('--tilt-ry');
                };
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedPictureId(item.id)}
                    onMouseMove={handleTiltMove}
                    onMouseLeave={handleTiltLeave}
                    style={{ '--card-delay': `${staggerDelay}ms` } as CSSProperties}
                    className={`anim-card-enter anim-tilt-card group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border text-left shadow-xs transition hover:-translate-y-0.5 hover:shadow-md ${CARD_TIER_CLASS[tier]}`}
                  >
                    <div className="anim-tilt-glare" aria-hidden="true" />
                    <div className="relative aspect-[3/4] w-full overflow-hidden bg-slate-900">
                      {item.coverImage ? (
                        <img
                          src={buildPictureFileUrl(item.coverImage, true)}
                          alt={item.title}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-slate-100 text-slate-400">
                          <ImageOff className="h-8 w-8" />
                        </div>
                      )}
                      <span className="absolute right-2 bottom-2 rounded-md bg-black/70 px-2 py-0.5 font-mono text-[10px] font-semibold text-white">
                        {item.startPage > 1 || item.endPage !== null
                          ? `${visiblePages}/${item.pageCount}P`
                          : `${item.pageCount}P`}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col justify-between p-3">
                      <div>
                        <h3
                          className="line-clamp-2 min-h-[2.25rem] text-xs leading-snug font-semibold text-slate-900"
                          title={item.title}
                        >
                          {item.title}
                        </h3>
                        {item.author && (
                          <p className="mt-1 flex items-center gap-1 truncate text-[11px] font-medium text-indigo-700">
                            <User className="h-3 w-3 shrink-0" />
                            <span className="truncate">{item.author}</span>
                          </p>
                        )}
                      </div>

                      <div className="mt-2 space-y-1">
                        <div className="flex items-center gap-0.5">
                          {Array.from({ length: 5 }, (_, idx) => (
                            <Star
                              key={idx}
                              className={`h-3.5 w-3.5 ${
                                idx + 1 <= item.favoriteLevel
                                  ? 'fill-amber-400 text-amber-500'
                                  : tier === 'none'
                                    ? 'text-slate-300'
                                    : 'text-slate-400/80'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="truncate text-[11px] text-slate-600">
                          閲覧数: <span className="font-medium text-slate-800">{item.accessCount}</span>
                          <span className="ml-2 text-slate-500">
                            P.{item.startPage}〜{end}
                          </span>
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                    <tr>
                      <th className="w-16 px-4 py-3">ID</th>
                      <th className="min-w-[240px] px-4 py-3">タイトル / キーワード</th>
                      <th className="w-36 px-4 py-3">作者名</th>
                      <th className="w-28 px-4 py-3">作成日</th>
                      <th className="w-28 px-4 py-3 text-right">ページ範囲</th>
                      <th className="w-24 px-4 py-3 text-center">お気に入り</th>
                      <th className="w-20 px-4 py-3 text-center">閲覧数</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 bg-white">
                    {pagedPictures.map((item) => {
                      const tier = getAccessTier(item.accessCount);
                      const tags = splitKeywords(item.keywords);
                      const end = item.endPage ?? item.pageCount;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => setSelectedPictureId(item.id)}
                          className={`cursor-pointer transition-colors ${ROW_TIER_CLASS[tier]}`}
                        >
                          <td className="px-4 py-3 font-mono text-xs text-slate-600">{item.id}</td>
                          <td className="px-4 py-3">
                            <div className="line-clamp-2 font-medium text-slate-900">
                              {item.title}
                            </div>
                            {tags.length > 0 && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {tags.slice(0, 4).map((tag) => (
                                  <span
                                    key={tag}
                                    className={`rounded-md px-1.5 py-0.5 text-[11px] text-slate-700 ${
                                      tier === 'none' ? 'bg-slate-100' : 'bg-white/75'
                                    }`}
                                  >
                                    #{tag}
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-slate-800">
                            {item.author ?? '-'}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs whitespace-nowrap text-slate-600">
                            {item.createdate ?? '-'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-xs whitespace-nowrap text-slate-700">
                            P.{item.startPage}〜{end} / {item.pageCount}
                          </td>
                          <td className="px-4 py-3 text-center whitespace-nowrap">
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                              <Star
                                className={`h-3.5 w-3.5 ${
                                  item.favoriteLevel > 0
                                    ? 'fill-amber-400 text-amber-500'
                                    : 'text-slate-400'
                                }`}
                              />
                              {item.favoriteLevel}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center font-mono text-xs font-medium text-slate-700">
                            {item.accessCount}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <Pagination
            page={safePage}
            size={pageSize}
            totalElements={totalElements}
            totalPages={totalPages}
            loading={loading}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
