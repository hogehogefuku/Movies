import {
  AlertCircle,
  ArrowLeft,
  ChevronRight,
  Folder,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../api/movieApi';
import { buildPictureFileUrl, pictureApi } from '../api/pictureApi';
import type { PictureBrowseResponse } from '../types/picture';
import { PictureLightbox } from './PictureLightbox';

type PictureSort = 'name_asc' | 'name_desc' | 'date_desc';

interface PictureGalleryViewProps {
  currentPath: string;
  onNavigatePath: (nextPath: string) => void;
}

export function PictureGalleryView({ currentPath, onNavigatePath }: PictureGalleryViewProps) {
  const [data, setData] = useState<PictureBrowseResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filterText, setFilterText] = useState('');
  const [sortBy, setSortBy] = useState<PictureSort>('name_asc');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const loadFolder = useCallback(async (pathToLoad: string) => {
    setLoading(true);
    setError(null);
    setLightboxIndex(null);
    try {
      const res = await pictureApi.browse(pathToLoad);
      setData(res);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(`${err.message} (${err.code})`);
      } else {
        setError('静止画フォルダの読み込みに失敗しました。');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setFilterText('');
    void loadFolder(currentPath);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [currentPath, loadFolder]);

  const queryLower = filterText.trim().toLowerCase();

  const visibleFolders = useMemo(() => {
    if (!data) {
      return [];
    }
    const list = queryLower
      ? data.folders.filter((f) => f.name.toLowerCase().includes(queryLower))
      : [...data.folders];

    list.sort((a, b) => {
      if (sortBy === 'date_desc') {
        return (b.lastModified ?? '').localeCompare(a.lastModified ?? '');
      }
      const cmp = a.name.localeCompare(b.name, 'ja', { numeric: true, sensitivity: 'base' });
      return sortBy === 'name_desc' ? -cmp : cmp;
    });
    return list;
  }, [data, queryLower, sortBy]);

  const visibleImages = useMemo(() => {
    if (!data) {
      return [];
    }
    const list = queryLower
      ? data.images.filter((img) => img.name.toLowerCase().includes(queryLower))
      : [...data.images];

    list.sort((a, b) => {
      if (sortBy === 'date_desc') {
        return (b.lastModified ?? '').localeCompare(a.lastModified ?? '');
      }
      const cmp = a.name.localeCompare(b.name, 'ja', { numeric: true, sensitivity: 'base' });
      return sortBy === 'name_desc' ? -cmp : cmp;
    });
    return list;
  }, [data, queryLower, sortBy]);

  const parentPath = useMemo(() => {
    if (!data || data.breadcrumbs.length <= 1) {
      return null;
    }
    return data.breadcrumbs[data.breadcrumbs.length - 2].path;
  }, [data]);

  return (
    <div className="space-y-4">
      {/* Toolbar: Breadcrumbs + Filter + Sort + Refresh */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Breadcrumbs */}
          <div className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
            {parentPath !== null && (
              <button
                type="button"
                onClick={() => onNavigatePath(parentPath)}
                title="ひとつ上のフォルダへ"
                className="mr-1 inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}

            {(data?.breadcrumbs ?? [{ name: 'Pictures', path: '' }]).map((crumb, idx, arr) => {
              const isLast = idx === arr.length - 1;
              return (
                <div key={crumb.path || 'root'} className="flex items-center gap-1">
                  {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                  <button
                    type="button"
                    disabled={isLast}
                    onClick={() => onNavigatePath(crumb.path)}
                    className={`rounded-md px-2 py-1 text-xs font-medium transition ${
                      isLast
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Search & Sort Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[200px] flex-1 sm:w-64 sm:flex-none">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="フォルダ・ファイル名を絞り込み..."
                className="w-full rounded-lg border border-slate-300 bg-slate-50 py-1.5 pr-8 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
              {filterText && (
                <button
                  type="button"
                  onClick={() => setFilterText('')}
                  aria-label="絞り込みをクリア"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <select
              aria-label="並び順"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as PictureSort)}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="name_asc">名前順（昇順）</option>
              <option value="name_desc">名前順（降順）</option>
              <option value="date_desc">更新日（新しい順）</option>
            </select>

            <button
              type="button"
              disabled={loading}
              onClick={() => void loadFolder(currentPath)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              再読込
            </button>
          </div>
        </div>

        {data && !loading && (
          <p className="mt-2.5 text-[11px] text-slate-500">
            フォルダ <strong className="text-slate-700">{visibleFolders.length}</strong> 件 / 画像{' '}
            <strong className="text-slate-700">{visibleImages.length}</strong> 枚
          </p>
        )}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white py-20 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          フォルダを読み込み中...
        </div>
      ) : visibleFolders.length === 0 && visibleImages.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white py-16 text-center text-sm text-slate-500">
          表示できるフォルダや画像がありません。
        </div>
      ) : (
        <div className="space-y-6">
          {/* Subfolders (Albums) */}
          {visibleFolders.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                <Folder className="h-4 w-4 text-amber-500" />
                フォルダ ({visibleFolders.length})
              </h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {visibleFolders.map((folder) => (
                  <button
                    key={folder.path}
                    type="button"
                    onClick={() => onNavigatePath(folder.path)}
                    className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-100">
                      {folder.coverImagePath ? (
                        <img
                          src={buildPictureFileUrl(folder.coverImagePath, true)}
                          alt={folder.name}
                          loading="lazy"
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-amber-400">
                          <Folder className="h-12 w-12 fill-amber-100" />
                        </div>
                      )}
                      <div className="absolute right-2 bottom-2 flex items-center gap-1 rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                        {folder.imageCount > 0 && <span>{folder.imageCount}枚</span>}
                        {folder.subfolderCount > 0 && (
                          <span>{folder.subfolderCount}フォルダ</span>
                        )}
                      </div>
                    </div>

                    <div className="p-2.5">
                      <p
                        className="line-clamp-2 text-xs font-semibold text-slate-900 group-hover:text-indigo-700"
                        title={folder.name}
                      >
                        {folder.name}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Images Grid */}
          {visibleImages.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-600 uppercase">
                <ImageIcon className="h-4 w-4 text-indigo-500" />
                画像 ({visibleImages.length})
              </h2>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {visibleImages.map((img, idx) => (
                  <button
                    key={img.path}
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md"
                  >
                    <div className="relative aspect-square w-full overflow-hidden bg-slate-900">
                      <img
                        src={buildPictureFileUrl(img.path, true)}
                        alt={img.name}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.04]"
                      />
                    </div>
                    <div className="px-2.5 py-2">
                      <p
                        className="truncate text-[11px] font-medium text-slate-700"
                        title={img.name}
                      >
                        {img.name}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {lightboxIndex !== null && visibleImages.length > 0 && (
        <PictureLightbox
          images={visibleImages}
          index={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
}
