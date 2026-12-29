import Hls from 'hls.js';
import { useEffect, useRef } from 'react';

interface HlsVideoPlayerProps {
  src: string;
  onReady?: () => void;
  onTimeUpdate?: (currentTime: number) => void;
  onError?: () => void;
}

export function HlsVideoPlayer({
  src,
  onReady,
  onTimeUpdate,
  onError,
}: HlsVideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const onReadyRef = useRef(onReady);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    onReadyRef.current = onReady;
    onErrorRef.current = onError;
  }, [onReady, onError]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    let hls: Hls | null = null;
    let recoveredMediaError = false;
    let nativeRetried = false;
    let retryTimer: number | null = null;

    const handleNativeLoadedMetadata = () => {
      onReadyRef.current?.();
      void video.play().catch(() => {
        // iPadOS Safari may require direct play tap when audio is enabled
      });
    };

    const handleNativeError = () => {
      if (!nativeRetried) {
        nativeRetried = true;
        retryTimer = window.setTimeout(() => {
          const sep = src.includes('?') ? '&' : '?';
          video.src = `${src}${sep}_r=1`;
          video.load();
        }, 900);
        return;
      }
      onErrorRef.current?.();
    };

    // iPad / iPhone Safari supports HLS natively via AVPlayer
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      video.addEventListener('loadedmetadata', handleNativeLoadedMetadata);
      video.addEventListener('error', handleNativeError);
    } else if (Hls.isSupported()) {
      hls = new Hls({
        lowLatencyMode: false,
        backBufferLength: 90,
        maxBufferLength: 30,
        manifestLoadingTimeOut: 20000,
        levelLoadingTimeOut: 20000,
        fragLoadingTimeOut: 20000,
      });

      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        onReadyRef.current?.();
        void video.play().catch(() => {
          // Ignore autoplay rejection
        });
      });

      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal || !hls) {
          return;
        }
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !recoveredMediaError) {
          recoveredMediaError = true;
          hls.recoverMediaError();
          return;
        }
        hls.destroy();
        hls = null;
        onErrorRef.current?.();
      });

      hls.loadSource(src);
      hls.attachMedia(video);
    } else {
      onErrorRef.current?.();
    }

    return () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
      video.removeEventListener('loadedmetadata', handleNativeLoadedMetadata);
      video.removeEventListener('error', handleNativeError);
      if (hls) {
        hls.destroy();
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  }, [src]);

  return (
    <video
      ref={videoRef}
      controls
      playsInline
      onTimeUpdate={(e) => onTimeUpdate?.(e.currentTarget.currentTime)}
      className="max-h-[75vh] w-full bg-black"
    />
  );
}
