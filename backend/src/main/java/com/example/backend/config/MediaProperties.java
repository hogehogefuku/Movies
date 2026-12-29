package com.example.backend.config;

import java.nio.file.Path;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.media")
public class MediaProperties {

    private static final long DEFAULT_CHUNK_SIZE_BYTES = 2L * 1024L * 1024L;
    private static final String DEFAULT_FFMPEG_PATH = "ffmpeg";
    private static final String DEFAULT_FFMPEG_PRESET = "ultrafast";
    private static final int DEFAULT_FFMPEG_CRF = 23;
    private static final int DEFAULT_HLS_SEGMENT_SECONDS = 4;
    private static final int DEFAULT_HLS_SESSION_TTL_MINUTES = 30;
    private static final String DEFAULT_PICTURES_ROOT = "\\\\192.168.1.50\\Vol1\\Pictures";
    private static final String DEFAULT_PICTURES_WORK_DIR = "\\\\192.168.1.50\\Vol1\\Pictures_WORK";
    private static final String DEFAULT_THUMBNAILS_DIR = "C:/MovieThumbnails";
    private static final List<String> DEFAULT_MOVIE_SCAN_ROOTS =
            List.of("\\\\192.168.1.50\\Vol1\\1", "\\\\192.168.1.50\\Vol2");
    private static final int DEFAULT_PICTURE_THUMBNAIL_MAX_SIZE = 480;

    private final List<PathMapping> pathMappings;
    private final long chunkSizeBytes;
    private final String ffmpegPath;
    private final String ffprobePath;
    private final String ffmpegPreset;
    private final int ffmpegCrf;
    private final String hlsCacheDir;
    private final int hlsSegmentSeconds;
    private final int hlsSessionTtlMinutes;
    private final String picturesRoot;
    private final String picturesWorkDir;
    private final String thumbnailsDir;
    private final List<String> movieScanRoots;
    private final int pictureThumbnailMaxSize;

    public MediaProperties(
            List<PathMapping> pathMappings,
            Long chunkSizeBytes,
            String ffmpegPath,
            String ffprobePath,
            String ffmpegPreset,
            Integer ffmpegCrf,
            String hlsCacheDir,
            Integer hlsSegmentSeconds,
            Integer hlsSessionTtlMinutes,
            String picturesRoot,
            Integer pictureThumbnailMaxSize,
            String picturesWorkDir,
            String thumbnailsDir,
            List<String> movieScanRoots) {
        this.pathMappings = pathMappings == null ? List.of() : List.copyOf(pathMappings);
        this.chunkSizeBytes =
                (chunkSizeBytes == null || chunkSizeBytes <= 0)
                        ? DEFAULT_CHUNK_SIZE_BYTES
                        : chunkSizeBytes;
        this.ffmpegPath =
                (ffmpegPath == null || ffmpegPath.isBlank())
                        ? DEFAULT_FFMPEG_PATH
                        : ffmpegPath.trim();
        this.ffprobePath =
                (ffprobePath == null || ffprobePath.isBlank())
                        ? deriveFfprobePath(this.ffmpegPath)
                        : ffprobePath.trim();
        this.ffmpegPreset =
                (ffmpegPreset == null || ffmpegPreset.isBlank())
                        ? DEFAULT_FFMPEG_PRESET
                        : ffmpegPreset.trim();
        this.ffmpegCrf =
                (ffmpegCrf == null || ffmpegCrf < 0 || ffmpegCrf > 51)
                        ? DEFAULT_FFMPEG_CRF
                        : ffmpegCrf;
        this.hlsCacheDir =
                (hlsCacheDir == null || hlsCacheDir.isBlank())
                        ? Path.of(System.getProperty("java.io.tmpdir"), "movies-hls").toString()
                        : hlsCacheDir.trim();
        this.hlsSegmentSeconds =
                (hlsSegmentSeconds == null || hlsSegmentSeconds < 2 || hlsSegmentSeconds > 15)
                        ? DEFAULT_HLS_SEGMENT_SECONDS
                        : hlsSegmentSeconds;
        this.hlsSessionTtlMinutes =
                (hlsSessionTtlMinutes == null || hlsSessionTtlMinutes < 1)
                        ? DEFAULT_HLS_SESSION_TTL_MINUTES
                        : hlsSessionTtlMinutes;
        this.picturesRoot =
                (picturesRoot == null || picturesRoot.isBlank())
                        ? DEFAULT_PICTURES_ROOT
                        : picturesRoot.trim();
        this.pictureThumbnailMaxSize =
                (pictureThumbnailMaxSize == null
                                || pictureThumbnailMaxSize < 120
                                || pictureThumbnailMaxSize > 1600)
                        ? DEFAULT_PICTURE_THUMBNAIL_MAX_SIZE
                        : pictureThumbnailMaxSize;
        this.picturesWorkDir =
                (picturesWorkDir == null || picturesWorkDir.isBlank())
                        ? DEFAULT_PICTURES_WORK_DIR
                        : picturesWorkDir.trim();
        this.thumbnailsDir =
                (thumbnailsDir == null || thumbnailsDir.isBlank())
                        ? DEFAULT_THUMBNAILS_DIR
                        : thumbnailsDir.trim();
        this.movieScanRoots =
                (movieScanRoots == null || movieScanRoots.isEmpty())
                        ? DEFAULT_MOVIE_SCAN_ROOTS
                        : List.copyOf(movieScanRoots);
    }

    static String deriveFfprobePath(String ffmpegExecutable) {
        if (ffmpegExecutable.endsWith("ffmpeg.exe")) {
            return ffmpegExecutable.substring(0, ffmpegExecutable.length() - "ffmpeg.exe".length())
                    + "ffprobe.exe";
        }
        if (ffmpegExecutable.endsWith("ffmpeg")) {
            return ffmpegExecutable.substring(0, ffmpegExecutable.length() - "ffmpeg".length())
                    + "ffprobe";
        }
        return "ffprobe";
    }

    public List<PathMapping> getPathMappings() {
        return pathMappings;
    }

    public long getChunkSizeBytes() {
        return chunkSizeBytes;
    }

    public String getFfmpegPath() {
        return ffmpegPath;
    }

    public String getFfprobePath() {
        return ffprobePath;
    }

    public String getFfmpegPreset() {
        return ffmpegPreset;
    }

    public int getFfmpegCrf() {
        return ffmpegCrf;
    }

    public String getHlsCacheDir() {
        return hlsCacheDir;
    }

    public int getHlsSegmentSeconds() {
        return hlsSegmentSeconds;
    }

    public int getHlsSessionTtlMinutes() {
        return hlsSessionTtlMinutes;
    }

    public String getPicturesRoot() {
        return picturesRoot;
    }

    public int getPictureThumbnailMaxSize() {
        return pictureThumbnailMaxSize;
    }

    public String getPicturesWorkDir() {
        return picturesWorkDir;
    }

    public String getThumbnailsDir() {
        return thumbnailsDir;
    }

    public List<String> getMovieScanRoots() {
        return movieScanRoots;
    }

    public record PathMapping(String uncPrefix, String localDir) {}
}
