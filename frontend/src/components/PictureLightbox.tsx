import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { buildPictureFileUrl } from '../api/pictureApi';
import type { PictureImageItem } from '../types/picture';

interface PictureLightboxProps {
  images: PictureImageItem[];
  index: number;
  onIndexChange: (nextIndex: number) => void;
  onClose: () => void;
}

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
  const [zoomed, setZoomed] = useState(false);
  const [playingSlideshow, setPlayingSlideshow] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const current = images[index];
  const hasPrev = index > 0;
  const hasNext = index < images.length - 1;
  const fullUrl = current ? buildPictureFileUrl(current.path, false) : '';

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

  // Reset zoom when switching image
  useEffect(() => {
    setZoomed(false);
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

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-black/95 text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label={current.name}
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/60 px-4 py-2.5 text-xs">
        <div className="flex min-w-0 items-center gap-3">
          <span className="shrink-0 rounded bg-white/15 px-2 py-0.5 font-mono font-semibold">
            {index + 1} / {images.length}
          </span>
          <span className="truncate font-medium text-slate-100" title={current.name}>
            {current.name}
          </span>
          <span className="hidden shrink-0 text-slate-400 sm:inline">
            ({formatFileSize(current.sizeBytes)})
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPlayingSlideshow((prev) => !prev)}
            title={playingSlideshow ? 'スライドショー停止 (Space)' : 'スライドショー開始 (Space)'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
              playingSlideshow
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'bg-white/10 text-slate-200 hover:bg-white/20'
            }`}
          >
            {playingSlideshow ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {playingSlideshow ? '停止' : '自動再生'}
          </button>

          <button
            type="button"
            onClick={() => setZoomed((prev) => !prev)}
            title={zoomed ? '画面に合わせる' : '拡大表示'}
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/20"
          >
            {zoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
            {zoomed ? '戻す' : '拡大'}
          </button>

          <a
            href={fullUrl}
            target="_blank"
            rel="noreferrer"
            title="別タブで原寸画像を開く"
            className="inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/20"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            原寸
          </a>

          <button
            type="button"
            onClick={onClose}
            title="閉じる (Esc)"
            className="rounded-md bg-white/10 p-1.5 text-slate-200 hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Image Area (supports iPad swipe) */}
      <div
        className={`relative flex flex-1 items-center justify-center ${
          zoomed ? 'overflow-auto p-4' : 'overflow-hidden p-2 sm:p-6'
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
            className="fixed top-1/2 left-3 z-10 -translate-y-1/2 rounded-full bg-black/55 p-3 text-white transition hover:bg-black/80"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        <img
          key={fullUrl}
          src={fullUrl}
          alt={current.name}
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((prev) => !prev);
          }}
          className={
            zoomed
              ? 'max-w-none cursor-zoom-out'
              : 'max-h-full max-w-full cursor-zoom-in object-contain'
          }
        />

        {hasNext && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onIndexChange(index + 1);
            }}
            aria-label="次の画像"
            className="fixed top-1/2 right-3 z-10 -translate-y-1/2 rounded-full bg-black/55 p-3 text-white transition hover:bg-black/80"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}
      </div>
    </div>
  );
}
