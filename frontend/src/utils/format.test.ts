import { describe, expect, it } from 'vitest';
import {
  buildMovieHlsUrl,
  buildMovieSearchQuery,
  buildMovieStreamUrl,
  buildMovieTranscodeUrl,
  buildThumbnailUrl,
  buildVlcCloseAllUrl,
  buildVlcGridLaunchUrl,
  buildVlcLaunchUrl,
  buildVlcMultiMovieGridEntries,
  buildVlcSameMovieGridEntries,
  canUseVlcPlayback,
  formatDuration,
  getAccessTier,
  getVisiblePages,
  isAppleMobileDevice,
  isBrowserStreamablePath,
  isTranscodeStreamablePath,
  splitKeywords,
} from './format';

describe('buildThumbnailUrl', () => {
  it('builds thumbnail jpg URL from base URL and uid', () => {
    expect(buildThumbnailUrl('abc123', 'http://192.168.1.100/thumbnails/')).toBe(
      'http://192.168.1.100/thumbnails/abc123.jpg',
    );
    expect(buildThumbnailUrl('abc123', 'http://192.168.1.100/thumbnails')).toBe(
      'http://192.168.1.100/thumbnails/abc123.jpg',
    );
  });
});

describe('buildVlcLaunchUrl', () => {
  it('encodes UNC path with custom protocol compatible with Vlc.java URLDecoder', () => {
    const uncPath = '\\\\192.168.1.50\\Vol2\\G\\ゴジラ 怪獣総進撃.m4v';
    const url = buildVlcLaunchUrl(uncPath, undefined, 'vlc');
    expect(url.startsWith('vlc:')).toBe(true);
    expect(decodeURIComponent(url.replace(/^[a-zA-Z]+:/, ''))).toBe(uncPath);
  });

  it('appends --start-time when provided', () => {
    const url = buildVlcLaunchUrl('C:\\movies\\demo.mp4', 125, 'vlc');
    expect(decodeURIComponent(url.replace(/^[a-zA-Z]+:/, ''))).toBe(
      'C:\\movies\\demo.mp4 --start-time=125',
    );
  });

  it('builds 6-window staggered grid launch URL (segments 2..7 of 7) and close-all URL', () => {
    const entries = buildVlcSameMovieGridEntries('\\\\192.168.1.50\\Vol2\\demo.mp4', 700);
    expect(entries).toHaveLength(6);
    expect(entries.map((e) => e.startTimeSeconds ?? 0)).toEqual([100, 200, 300, 400, 500, 600]);

    const gridUrl = buildVlcGridLaunchUrl(entries, 'vlc');
    expect(gridUrl.startsWith('vlc:')).toBe(true);
    const decoded = decodeURIComponent(gridUrl.replace(/^vlc:/, ''));
    expect(decoded.startsWith('GRID6||')).toBe(true);
    expect(decoded.split('||')).toHaveLength(7);
    expect(buildVlcCloseAllUrl('vlc')).toBe('vlc:CLOSE_ALL');
  });

  it('builds multi-movie grid entries with optional 20% intro skip', () => {
    const movies = [
      { path: '\\\\192.168.1.50\\Vol2\\a.mp4', duration: 1000 },
      { path: '\\\\192.168.1.50\\Vol2\\b.mp4', duration: 40 },
      { path: null, duration: 500 },
    ];
    const skipped = buildVlcMultiMovieGridEntries(movies, true);
    expect(skipped).toEqual([
      { filePath: '\\\\192.168.1.50\\Vol2\\a.mp4', startTimeSeconds: 200 },
      { filePath: '\\\\192.168.1.50\\Vol2\\b.mp4' },
    ]);

    const fromStart = buildVlcMultiMovieGridEntries(movies, false);
    expect(fromStart).toEqual([
      { filePath: '\\\\192.168.1.50\\Vol2\\a.mp4' },
      { filePath: '\\\\192.168.1.50\\Vol2\\b.mp4' },
    ]);
  });
});

describe('isAppleMobileDevice / canUseVlcPlayback', () => {
  it('detects iPhone, legacy iPad, and iPadOS 13+ Safari (Macintosh with touch points)', () => {
    expect(
      isAppleMobileDevice({
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
        platform: 'iPhone',
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      isAppleMobileDevice({
        userAgent: 'Mozilla/5.0 (iPad; CPU OS 12_5 like Mac OS X) AppleWebKit/605.1.15',
        platform: 'iPad',
        maxTouchPoints: 5,
      }),
    ).toBe(true);
    expect(
      canUseVlcPlayback({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 5,
      }),
    ).toBe(false);
  });

  it('keeps VLC enabled on Windows and macOS desktop browsers', () => {
    expect(
      canUseVlcPlayback({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
        platform: 'Win32',
        maxTouchPoints: 0,
      }),
    ).toBe(true);
    expect(
      canUseVlcPlayback({
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
        platform: 'Win32',
        maxTouchPoints: 10,
      }),
    ).toBe(true);
    expect(
      canUseVlcPlayback({
        userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',
        platform: 'MacIntel',
        maxTouchPoints: 0,
      }),
    ).toBe(true);
  });
});

describe('stream helpers', () => {
  it('builds stream/transcode URLs and checks browser/transcode streamability', () => {
    expect(buildMovieStreamUrl(42, 'http://localhost:8080/')).toBe(
      'http://localhost:8080/api/v1/movies/42/stream',
    );
    expect(buildMovieTranscodeUrl(42, 0, '/movies')).toBe('/movies/api/v1/movies/42/transcode');
    expect(buildMovieTranscodeUrl(42, 125.8, '/movies/')).toBe(
      '/movies/api/v1/movies/42/transcode?start=125',
    );
    expect(buildMovieHlsUrl(42, 'audio', 0, '/movies')).toBe(
      '/movies/api/v1/movies/42/hls/audio/0/index.m3u8',
    );
    expect(buildMovieHlsUrl(42, 'full', 95.4, '/movies/')).toBe(
      '/movies/api/v1/movies/42/hls/full/95/index.m3u8',
    );
    expect(isBrowserStreamablePath('\\\\192.168.1.50\\Vol2\\a.mp4')).toBe(true);
    expect(isBrowserStreamablePath('\\\\192.168.1.50\\Vol2\\a.M4V')).toBe(true);
    expect(isBrowserStreamablePath('\\\\192.168.1.50\\Vol2\\a.wmv')).toBe(false);
    expect(isBrowserStreamablePath('\\\\192.168.1.50\\Vol2\\a.avi')).toBe(false);
    expect(isBrowserStreamablePath(null)).toBe(false);
    expect(isTranscodeStreamablePath('\\\\192.168.1.50\\Vol2\\a.WMV')).toBe(true);
    expect(isTranscodeStreamablePath('\\\\192.168.1.50\\Vol2\\a.avi')).toBe(true);
    expect(isTranscodeStreamablePath('\\\\192.168.1.50\\Vol2\\a.mp4')).toBe(false);
    expect(isTranscodeStreamablePath(null)).toBe(false);
  });
});

describe('getAccessTier', () => {
  it('classifies gold (>50), silver (>30), bronze (>15), and none (<=15)', () => {
    expect(getAccessTier(null)).toBe('none');
    expect(getAccessTier(0)).toBe('none');
    expect(getAccessTier(15)).toBe('none');
    expect(getAccessTier(16)).toBe('bronze');
    expect(getAccessTier(30)).toBe('bronze');
    expect(getAccessTier(31)).toBe('silver');
    expect(getAccessTier(50)).toBe('silver');
    expect(getAccessTier(51)).toBe('gold');
    expect(getAccessTier(120)).toBe('gold');
  });
});

describe('formatDuration', () => {
  it('formats minutes and seconds cleanly', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(65)).toBe('01:05');
    expect(formatDuration(3661)).toBe('1:01:01');
  });

  it('returns hyphen for null or negative values', () => {
    expect(formatDuration(null)).toBe('-');
    expect(formatDuration(undefined)).toBe('-');
    expect(formatDuration(-5)).toBe('-');
  });
});

describe('splitKeywords', () => {
  it('splits comma, Japanese comma, and whitespace separated tags', () => {
    expect(splitKeywords('sci-fi, classic、名作  action')).toEqual([
      'sci-fi',
      'classic',
      '名作',
      'action',
    ]);
    expect(splitKeywords(null)).toEqual([]);
    expect(splitKeywords('   ')).toEqual([]);
  });
});

describe('buildMovieSearchQuery', () => {
  it('omits empty values and serializes populated parameters', () => {
    const qs = buildMovieSearchQuery({
      q: '  space  ',
      minFavoriteLevel: 3,
      hasStats: true,
      page: 0,
      size: 20,
      sort: 'favoriteLevel,desc',
    });
    expect(qs).toBe(
      'q=space&minFavoriteLevel=3&hasStats=true&page=0&size=20&sort=favoriteLevel%2Cdesc',
    );
  });
});

describe('getVisiblePages', () => {
  it('renders ellipsis for large page counts', () => {
    expect(getVisiblePages(0, 0)).toEqual([]);
    expect(getVisiblePages(0, 5)).toEqual([0, 1, 2, 3, 4]);
    expect(getVisiblePages(5, 20)).toEqual([0, 'ellipsis', 4, 5, 6, 'ellipsis', 19]);
  });
});
