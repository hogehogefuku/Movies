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

    private final List<PathMapping> pathMappings;
    private final long chunkSizeBytes;
    private final String ffmpegPath;
    private final String ffprobePath;
    private final String ffmpegPreset;
    private final int ffmpegCrf;
    private final String hlsCacheDir;
    private final int hlsSegmentSeconds;
    private final int hlsSessionTtlMinutes;

    public MediaProperties(
            List<PathMapping> pathMappings,
            Long chunkSizeBytes,
            String ffmpegPath,
            String ffprobePath,
            String ffmpegPreset,
            Integer ffmpegCrf,
            String hlsCacheDir,
            Integer hlsSegmentSeconds,
            Integer hlsSessionTtlMinutes) {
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

    public record PathMapping(String uncPrefix, String localDir) {}
}
