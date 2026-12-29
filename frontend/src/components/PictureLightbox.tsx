import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { buildPictureFileUrl } from '../api/pictureApi';
import type { PictureImageItem } from '../types/picture';

interface PictureLightboxProps {
  images: PictureImageItem[];
  index: number;
  onIndexChange: (nextIndex: number) => void;
  onClose: () => void;
}

type ViewFitMode = 'fit' | 'cover' | 'zoom';

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PictureLightbox({
  images,
  index,
  onIndexChange,
  onClose,
}: PictureLightboxProps) {
  const [fitMode, setFitMode] = useState<ViewFitMode>('fit');
  const [playingSlideshow, setPlayingSlideshow] = useState(false);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [imageNaturalSize, setImageNaturalSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const stageRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const current = images[index];
  const hasPrev = index > 0;
  const hasNext = index < images.length - 1;
  const fullUrl = current ? buildPictureFileUrl(current.path, false) : '';
  const zoomed = fitMode === 'zoom';

  // Lock background page scroll (prevents iPad Safari viewport jump & black gaps)
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Track exact live viewport stage dimensions (updates on iPad rotation & Safari toolbar changes)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) {
      return;
    }
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      setStageSize({ width: rect.width, height: rect.height });
    };
    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Preload adjacent images for instant flipping
  useEffect(() => {
    const preloadIndices = [index + 1, index - 1];
    for (const idx of preloadIndices) {
      if (idx >= 0 && idx < images.length) {
        const preloader = new Image();
        preloader.src = buildPictureFileUrl(images[idx].path, false);
      }
    }
  }, [images, index]);

  // Reset zoom and measured natural image ratio when switching image
  useEffect(() => {
    setFitMode((prev) => (prev === 'zoom' ? 'fit' : prev));
    setImageNaturalSize(null);
  }, [index]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && hasPrev) {
        onIndexChange(index - 1);
      } else if (e.key === 'ArrowRight' && hasNext) {
        onIndexChange(index + 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        setPlayingSlideshow((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasNext, hasPrev, index, onClose, onIndexChange]);

  // Optional slideshow auto-advance
  useEffect(() => {
    if (!playingSlideshow) {
      return;
    }
    const timer = window.setInterval(() => {
      if (index < images.length - 1) {
        onIndexChange(index + 1);
      } else {
        setPlayingSlideshow(false);
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [images.length, index, onIndexChange, playingSlideshow]);

  if (!current) {
    return null;
  }

  // Compute optimal sizing in 'fit' mode so images smaller than iPad's screen
  // scale cleanly up to full height/width without black gaps, while keeping
  // clicks outside the image area able to close the lightbox.
  let imageClassName = 'block h-full w-full cursor-zoom-in object-contain';
  if (fitMode === 'zoom') {
    imageClassName = 'mx-auto block max-w-none cursor-zoom-out';
  } else if (fitMode === 'cover') {
    imageClassName = 'block h-full w-full cursor-zoom-in object-cover';
  } else if (
    imageNaturalSize &&
    imageNaturalSize.width > 0 &&
    imageNaturalSize.height > 0 &&
    stageSize.width > 0 &&
    stageSize.height > 0
  ) {
    const stageRatio = stageSize.width / stageSize.height;
    const imageRatio = imageNaturalSize.width / imageNaturalSize.height;
    imageClassName =
      imageRatio >= stageRatio
        ? 'block w-full h-auto max-h-full cursor-zoom-in'
        : 'block h-full w-auto max-w-full cursor-zoom-in';
  }

  const content = (
    <div
      className="fixed inset-0 z-50 h-dvh w-screen overflow-hidden overscroll-none bg-black text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label={current.name}
    >
      {/* Floating Overlay Top Bar (reclaims full vertical height on iPad) */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/45 to-transparent px-3 pt-[max(0.625rem,env(safe-area-inset-top))] pb-4 text-xs sm:px-4">
        <div className="pointer-events-auto flex min-w-0 items-center gap-2.5">
          <span className="shrink-0 rounded bg-black/55 px-2 py-0.5 font-mono font-semibold backdrop-blur-xs">
            {index + 1} / {images.length}
          </span>
          <span
            className="truncate font-medium text-slate-100 drop-shadow-xs"
            title={current.name}
          >
            {current.name}
          </span>
          <span className="hidden shrink-0 text-slate-300 sm:inline">
            ({formatFileSize(current.sizeBytes)})
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPlayingSlideshow((prev) => !prev)}
            title={playingSlideshow ? 'スライドショー停止 (Space)' : 'スライドショー開始 (Space)'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium backdrop-blur-xs transition ${
              playingSlideshow
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'bg-black/55 text-slate-100 hover:bg-white/25'
            }`}
          >
            {playingSlideshow ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playingSlideshow ? '停止' : '自動再生'}
          </button>

          <button
            type="button"
            onClick={() => setFitMode((prev) => (prev === 'cover' ? 'fit' : 'cover'))}
            title={fitMode === 'cover' ? '全体表示に戻す' : '上下左右の余白なしで画面いっぱいに表示'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium backdrop-blur-xs transition ${
              fitMode === 'cover'
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'bg-black/55 text-slate-100 hover:bg-white/25'
            }`}
          >
            {fitMode === 'cover' ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
            {fitMode === 'cover' ? '全体表示' : '余白なし'}
          </button>

          <button
            type="button"
            onClick={() => setFitMode((prev) => (prev === 'zoom' ? 'fit' : 'zoom'))}
            title={zoomed ? '画面に合わせる' : '原寸拡大表示'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium backdrop-blur-xs transition ${
              zoomed
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'bg-black/55 text-slate-100 hover:bg-white/25'
            }`}
          >
            {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            {zoomed ? '戻す' : '拡大'}
          </button>

          <a
            href={fullUrl}
            target="_blank"
            rel="noreferrer"
            title="別タブで原寸画像を開く"
            className="inline-flex items-center gap-1 rounded-md bg-black/55 px-2.5 py-1.5 text-xs font-medium text-slate-100 backdrop-blur-xs hover:bg-white/25"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            原寸
          </a>

          <button
            type="button"
            onClick={onClose}
            title="閉じる (Esc)"
            className="rounded-md bg-black/55 p-1.5 text-slate-100 backdrop-blur-xs hover:bg-white/25"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Image Area (full 100dvh, supports iPad swipe) */}
      <div
        ref={stageRef}
        className={`relative h-full w-full min-h-0 ${
          zoomed
            ? 'touch-pan-x touch-pan-y overflow-auto p-0 pt-12'
            : 'flex touch-none items-center justify-center overflow-hidden p-0'
        }`}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            onClose();
          }
        }}
        onTouchStart={(e) => {
          if (zoomed || e.touches.length !== 1) {
            touchStartRef.current = null;
            return;
          }
          touchStartRef.current = {
            x: e.touches[0].clientX,
            y: e.touches[0].clientY,
          };
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current || e.changedTouches.length !== 1) {
            return;
          }
          const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
          const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
          touchStartRef.current = null;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            if (dx < 0 && hasNext) {
              onIndexChange(index + 1);
            } else if (dx > 0 && hasPrev) {
              onIndexChange(index - 1);
            }
          }
        }}
      >
        {hasPrev && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onIndexChange(index - 1);
            }}
            aria-label="前の画像"
            className="fixed top-1/2 left-3 z-20 -translate-y-1/2 rounded-full bg-black/55 p-3 text-white transition hover:bg-black/80"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        <img
          key={fullUrl}
          src={fullUrl}
          alt={current.name}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setImageNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            setFitMode((prev) => (prev === 'zoom' ? 'fit' : 'zoom'));
          }}
          className={imageClassName}
        />

        {hasNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onIndexChange(index + 1);
            }}
            aria-label="次の画像"
            className="fixed top-1/2 right-3 z-20 -translate-y-1/2 rounded-full bg-black/55 p-3 text-white transition hover:bg-black/80"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}
