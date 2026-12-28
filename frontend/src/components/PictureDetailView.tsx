import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  Star,
  User,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../api/movieApi';
import { buildPictureFileUrl, pictureApi } from '../api/pictureApi';
import type {
  Picture,
  PictureImageItem,
  PicturePagesResponse,
  PictureStatsRequest,
} from '../types/picture';
import { PictureLightbox } from './PictureLightbox';

interface PictureDetailViewProps {
  picture: Picture;
  savingStats: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onBack: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSaveStats: (uid: string, payload: PictureStatsRequest, successMsg?: string) => Promise<void>;
  onIncrementAccess: (uid: string) => Promise<void>;
}

function formatSlashDate(isoDate: string | null): string {
  return isoDate ? isoDate.replace(/-/g, '/') : '-';
}

export function PictureDetailView({
  picture,
  savingStats,
  hasPrev,
  hasNext,
  onBack,
  onPrev,
  onNext,
  onSaveStats,
  onIncrementAccess,
}: PictureDetailViewProps) {
  const [author, setAuthor] = useState(picture.author ?? '');
  const [keywords, setKeywords] = useState(picture.keywords ?? '');
  const [startPageInput, setStartPageInput] = useState(String(picture.startPage || 1));
  const [endPageInput, setEndPageInput] = useState(
    picture.endPage != null ? String(picture.endPage) : '',
  );
  const [formError, setFormError] = useState<string | null>(null);

  const [showAllPages, setShowAllPages] = useState(false);
  const [pagesData, setPagesData] = useState<PicturePagesResponse | null>(null);
  const [loadingPages, setLoadingPages] = useState(true);
  const [pagesError, setPagesError] = useState<string | null>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const incrementedIdRef = useRef<number | null>(null);

  // Sync form fields and increment access once when opening a picture
  useEffect(() => {
    setAuthor(picture.author ?? '');
    setKeywords(picture.keywords ?? '');
    setStartPageInput(String(picture.startPage || 1));
    setEndPageInput(picture.endPage != null ? String(picture.endPage) : '');
    setFormError(null);
    setShowAllPages(false);
    setLightboxIndex(null);
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (incrementedIdRef.current !== picture.id) {
      incrementedIdRef.current = picture.id;
      void onIncrementAccess(picture.uid);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picture.id, picture.uid]);

  // Sync range inputs when updated from server (e.g. via 1-click page buttons)
  useEffect(() => {
    setStartPageInput(String(picture.startPage || 1));
    setEndPageInput(picture.endPage != null ? String(picture.endPage) : '');
  }, [picture.startPage, picture.endPage]);

  const loadPages = useCallback(async (id: number, includeAll: boolean) => {
    setLoadingPages(true);
    setPagesError(null);
    try {
      const res = await pictureApi.getPages(id, includeAll);
      setPagesData(res);
    } catch (err) {
      setPagesError(
        err instanceof ApiError ? err.message : 'ページ画像の読み込みに失敗しました。',
      );
    } finally {
      setLoadingPages(false);
    }
  }, []);

  useEffect(() => {
    void loadPages(picture.id, showAllPages);
  }, [loadPages, picture.id, picture.startPage, picture.endPage, showAllPages]);

  // Keyboard shortcuts when lightbox is closed
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (lightboxIndex !== null) {
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (isTyping) {
        return;
      }
      if (e.key === 'Escape') {
        onBack();
      } else if (e.key === 'ArrowLeft' && hasPrev) {
        onPrev();
      } else if (e.key === 'ArrowRight' && hasNext) {
        onNext();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasNext, hasPrev, lightboxIndex, onBack, onNext, onPrev]);

  const totalPages = pagesData?.totalPages ?? picture.pageCount;

  const parseStartEnd = (
    rawStart: string,
    rawEnd: string,
  ): { startPage: number; endPage: number | null; error: string | null } => {
    const parsedStart = Number(rawStart.trim() || '1');
    if (!Number.isInteger(parsedStart) || parsedStart < 1) {
      return { startPage: 1, endPage: null, error: '開始ページは 1 以上の整数で入力してください。' };
    }
    if (totalPages > 0 && parsedStart > totalPages) {
      return {
        startPage: 1,
        endPage: null,
        error: `開始ページは総ページ数（${totalPages}）以下で指定してください。`,
      };
    }

    const trimmedEnd = rawEnd.trim();
    if (trimmedEnd === '') {
      return { startPage: parsedStart, endPage: null, error: null };
    }
    const parsedEnd = Number(trimmedEnd);
    if (!Number.isInteger(parsedEnd) || parsedEnd < 1) {
      return {
        startPage: parsedStart,
        endPage: null,
        error: '終了ページは 1 以上の整数（または空欄）で入力してください。',
      };
    }
    if (parsedEnd < parsedStart) {
      return {
        startPage: parsedStart,
        endPage: parsedEnd,
        error: '終了ページは開始ページ以上で指定してください。',
      };
    }
    if (totalPages > 0 && parsedEnd > totalPages) {
      return {
        startPage: parsedStart,
        endPage: parsedEnd,
        error: `終了ページは総ページ数（${totalPages}）以下で指定してください。`,
      };
    }
    return { startPage: parsedStart, endPage: parsedEnd, error: null };
  };

  const handleStarClick = (level: number) => {
    const nextLevel = picture.favoriteLevel === level ? 0 : level;
    void onSaveStats(
      picture.uid,
      {
        author: picture.author,
        favoriteLevel: nextLevel,
        keywords: picture.keywords,
        startPage: picture.startPage || 1,
        endPage: picture.endPage,
      },
      `お気に入り度を ${nextLevel} に更新しました。`,
    );
  };

  const handleSubmitForm = async (e: FormEvent) => {
    e.preventDefault();
    const { startPage, endPage, error } = parseStartEnd(startPageInput, endPageInput);
    if (error) {
      setFormError(error);
      return;
    }
    setFormError(null);
    await onSaveStats(
      picture.uid,
      {
        author: author.trim() === '' ? null : author.trim(),
        favoriteLevel: picture.favoriteLevel,
        keywords: keywords.trim() === '' ? null : keywords.trim(),
        startPage,
        endPage,
      },
      '静止画情報（作者・キーワード・表示範囲）を更新しました。',
    );
  };

  const handleQuickSetStart = (pageNum: number) => {
    const currentEnd = picture.endPage;
    const adjustedEnd = currentEnd != null && currentEnd < pageNum ? pageNum : currentEnd;
    setFormError(null);
    void onSaveStats(
      picture.uid,
      {
        author: author.trim() === '' ? null : author.trim(),
        favoriteLevel: picture.favoriteLevel,
        keywords: keywords.trim() === '' ? null : keywords.trim(),
        startPage: pageNum,
        endPage: adjustedEnd,
      },
      `開始ページを ${pageNum} に設定しました。`,
    );
  };

  const handleQuickSetEnd = (pageNum: number) => {
    const currentStart = picture.startPage || 1;
    const adjustedStart = currentStart > pageNum ? pageNum : currentStart;
    setFormError(null);
    void onSaveStats(
      picture.uid,
      {
        author: author.trim() === '' ? null : author.trim(),
        favoriteLevel: picture.favoriteLevel,
        keywords: keywords.trim() === '' ? null : keywords.trim(),
        startPage: adjustedStart,
        endPage: pageNum,
      },
      `終了ページを ${pageNum} に設定しました。`,
    );
  };

  const handleResetRange = () => {
    setFormError(null);
    void onSaveStats(
      picture.uid,
      {
        author: author.trim() === '' ? null : author.trim(),
        favoriteLevel: picture.favoriteLevel,
        keywords: keywords.trim() === '' ? null : keywords.trim(),
        startPage: 1,
        endPage: null,
      },
      '表示ページ範囲を全ページ（1〜最終）に戻しました。',
    );
  };

  const lightboxImages: PictureImageItem[] = useMemo(() => {
    if (!pagesData) {
      return [];
    }
    return pagesData.pages.map((p) => ({
      name: `[P.${p.pageNumber}] ${p.name}`,
      path: p.path,
      sizeBytes: p.sizeBytes,
      lastModified: null,
      extension: p.extension,
    }));
  }, [pagesData]);

  const effectiveStart = pagesData?.startPage ?? picture.startPage;
  const effectiveEnd = pagesData?.endPage ?? (picture.endPage ?? picture.pageCount);
  const visiblePageCount = Math.max(0, effectiveEnd - effectiveStart + 1);

  return (
    <div className="space-y-4">
      {/* Title */}
      <h2 className="text-2xl font-bold tracking-tight text-slate-900 break-words">
        {picture.title}
      </h2>

      {/* Detail & Edit Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onBack}
              title="一覧に戻る (Esc)"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <button
              type="button"
              disabled={!pagesData || pagesData.pages.length === 0}
              onClick={() => setLightboxIndex(0)}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-4 py-2 text-xs font-semibold tracking-wide text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-45"
            >
              <BookOpen className="h-3.5 w-3.5" />
              最初から読む ({visiblePageCount} ページ)
            </button>

            <button
              type="button"
              onClick={onBack}
              className="rounded-md bg-slate-400 px-5 py-2 text-xs font-semibold text-white transition hover:bg-slate-500"
            >
              戻る
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={!hasPrev}
              onClick={onPrev}
              title="前の作品 (←)"
              className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              前へ
            </button>
            <button
              type="button"
              disabled={!hasNext}
              onClick={onNext}
              title="次の作品 (→)"
              className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-35"
            >
              次へ
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Metadata + Editable Form */}
        <form onSubmit={handleSubmitForm} className="mt-5 space-y-2.5 text-sm">
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-baseline">
            <span className="text-xs font-medium text-slate-600">path:</span>
            <span className="font-mono text-xs break-all text-slate-700">{picture.path}</span>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-baseline">
            <span className="text-xs font-medium text-slate-600">Pages:</span>
            <span className="text-xs text-slate-800">
              表示範囲: <strong className="font-semibold">P.{effectiveStart} 〜 P.{effectiveEnd}</strong>（
              {visiblePageCount} 枚表示 / 全 {totalPages} 枚）
            </span>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-baseline">
            <span className="text-xs font-medium text-slate-600">createdate:</span>
            <span className="text-xs text-slate-800">{formatSlashDate(picture.createdate)}</span>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-baseline">
            <span className="text-xs font-medium text-slate-600">Access Count:</span>
            <span className="text-xs text-slate-800">{picture.accessCount} 回</span>
          </div>

          <div className="grid grid-cols-1 gap-1 sm:grid-cols-[130px_1fr] sm:items-center">
            <span className="text-xs font-medium text-slate-600">Favorite Level:</span>
            <div className="flex flex-wrap items-center gap-1">
              {Array.from({ length: 5 }, (_, idx) => {
                const level = idx + 1;
                const filled = level <= picture.favoriteLevel;
                return (
                  <button
                    key={level}
                    type="button"
                    disabled={savingStats}
                    onClick={() => handleStarClick(level)}
                    title={
                      picture.favoriteLevel === level
                        ? 'クリックで 0 に戻して即保存'
                        : `クリックでお気に入り度を ${level} に即保存`
                    }
                    className="rounded p-0.5 transition hover:scale-110 disabled:opacity-50"
                  >
                    <Star
                      className={`h-5 w-5 ${
                        filled
                          ? 'fill-amber-400 text-amber-500'
                          : 'text-slate-300 hover:text-amber-300'
                      }`}
                    />
                  </button>
                );
              })}
              <span className="ml-1 text-xs font-medium text-slate-600">
                ({picture.favoriteLevel})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-1.5 pt-1 sm:grid-cols-[130px_1fr] sm:items-center">
            <label
              htmlFor="picture-author"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600"
            >
              <User className="h-3.5 w-3.5 text-slate-400" />
              作者名:
            </label>
            <input
              id="picture-author"
              type="text"
              maxLength={255}
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              placeholder="作者名を入力..."
              className="max-w-md rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[130px_1fr] sm:items-center">
            <span className="text-xs font-medium text-slate-600">表示ページ範囲:</span>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                開始
                <input
                  type="number"
                  min={1}
                  max={totalPages > 0 ? totalPages : undefined}
                  value={startPageInput}
                  onChange={(e) => setStartPageInput(e.target.value)}
                  className="w-20 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <span className="text-xs text-slate-400">〜</span>
              <label className="inline-flex items-center gap-1 text-xs text-slate-600">
                終了
                <input
                  type="number"
                  min={1}
                  max={totalPages > 0 ? totalPages : undefined}
                  value={endPageInput}
                  onChange={(e) => setEndPageInput(e.target.value)}
                  placeholder={totalPages > 0 ? String(totalPages) : '最終'}
                  className="w-24 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </label>
              <span className="text-[11px] text-slate-400">（終了空欄＝最終ページまで）</span>
              {(picture.startPage > 1 || picture.endPage !== null) && (
                <button
                  type="button"
                  disabled={savingStats}
                  onClick={handleResetRange}
                  className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  範囲リセット
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[130px_1fr] sm:items-center">
            <label htmlFor="picture-keywords" className="text-xs font-medium text-slate-600">
              Keywords:
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                id="picture-keywords"
                type="text"
                maxLength={2000}
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
                placeholder="半角スペース区切りで入力 (例: タグ1 タグ2)"
                className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
              />
              <button
                type="submit"
                disabled={savingStats}
                className="shrink-0 rounded-md bg-slate-700 px-5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
              >
                {savingStats ? '更新中...' : '更新'}
              </button>
            </div>
          </div>

          {formError && (
            <div className="flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
        </form>

        {/* Page List Section */}
        <div className="mt-6 border-t border-slate-200 pt-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600">
              {showAllPages ? (
                <span>
                  全 <strong className="text-slate-900">{totalPages}</strong> ページを表示中（
                  <strong className="text-indigo-700">
                    P.{effectiveStart}〜P.{effectiveEnd}
                  </strong>{' '}
                  が表示対象）
                </span>
              ) : (
                <span>
                  表示対象ページ：
                  <strong className="text-slate-900">
                    P.{effectiveStart} 〜 P.{effectiveEnd}
                  </strong>
                  （{pagesData?.pages.length ?? 0} 枚）
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowAllPages((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                showAllPages
                  ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {showAllPages ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              {showAllPages ? '範囲内のみ表示に戻す' : '全ページ表示（開始・終了ページ指定）'}
            </button>
          </div>

          {pagesError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{pagesError}</span>
            </div>
          )}

          {loadingPages ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
              ページを読み込み中...
            </div>
          ) : !pagesData || pagesData.pages.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500">
              表示できるページがありません。
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
              {pagesData.pages.map((page, idx) => (
                <div
                  key={page.path}
                  className={`group flex flex-col overflow-hidden rounded-xl border bg-white shadow-xs transition ${
                    page.inRange
                      ? 'border-slate-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-md'
                      : 'border-dashed border-slate-300 opacity-55 hover:opacity-90'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className="relative aspect-[3/4] w-full overflow-hidden bg-slate-900 text-left"
                  >
                    <img
                      src={buildPictureFileUrl(page.path, true)}
                      alt={page.name}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                    <span
                      className={`absolute top-2 left-2 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-white ${
                        page.inRange ? 'bg-black/70' : 'bg-rose-600/85'
                      }`}
                    >
                      P.{page.pageNumber}
                      {!page.inRange && ' 非表示'}
                    </span>
                  </button>

                  {showAllPages ? (
                    <div className="flex items-center gap-1 border-t border-slate-100 bg-slate-50 p-1.5">
                      <button
                        type="button"
                        disabled={savingStats}
                        onClick={() => handleQuickSetStart(page.pageNumber)}
                        className="flex-1 rounded bg-indigo-600 px-1.5 py-1 text-[10px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        開始にする
                      </button>
                      <button
                        type="button"
                        disabled={savingStats}
                        onClick={() => handleQuickSetEnd(page.pageNumber)}
                        className="flex-1 rounded bg-slate-700 px-1.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                      >
                        終了にする
                      </button>
                    </div>
                  ) : (
                    <div className="px-2 py-1.5">
                      <p className="truncate text-[11px] text-slate-600" title={page.name}>
                        {page.name}
                      </p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {lightboxIndex !== null && lightboxImages.length > 0 && (
        <PictureLightbox
          images={lightboxImages}
          index={lightboxIndex}
          onIndexChange={setLightboxIndex}
          onClose={() => setLightboxIndex(null)}
        />
      )}
    </div>
  );
}
