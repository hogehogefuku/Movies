package com.example.backend.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.media")
public class MediaProperties {

    private static final long DEFAULT_CHUNK_SIZE_BYTES = 2L * 1024L * 1024L;
    private static final String DEFAULT_FFMPEG_PATH = "ffmpeg";
    private static final String DEFAULT_FFMPEG_PRESET = "ultrafast";
    private static final int DEFAULT_FFMPEG_CRF = 23;

    private final List<PathMapping> pathMappings;
    private final long chunkSizeBytes;
    private final String ffmpegPath;
    private final String ffmpegPreset;
    private final int ffmpegCrf;

    public MediaProperties(
            List<PathMapping> pathMappings,
            Long chunkSizeBytes,
            String ffmpegPath,
            String ffmpegPreset,
            Integer ffmpegCrf) {
        this.pathMappings = pathMappings == null ? List.of() : List.copyOf(pathMappings);
        this.chunkSizeBytes =
                (chunkSizeBytes == null || chunkSizeBytes <= 0)
                        ? DEFAULT_CHUNK_SIZE_BYTES
                        : chunkSizeBytes;
        this.ffmpegPath =
                (ffmpegPath == null || ffmpegPath.isBlank())
                        ? DEFAULT_FFMPEG_PATH
                        : ffmpegPath.trim();
        this.ffmpegPreset =
                (ffmpegPreset == null || ffmpegPreset.isBlank())
                        ? DEFAULT_FFMPEG_PRESET
                        : ffmpegPreset.trim();
        this.ffmpegCrf =
                (ffmpegCrf == null || ffmpegCrf < 0 || ffmpegCrf > 51)
                        ? DEFAULT_FFMPEG_CRF
                        : ffmpegCrf;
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

    public String getFfmpegPreset() {
        return ffmpegPreset;
    }

    public int getFfmpegCrf() {
        return ffmpegCrf;
    }

    public record PathMapping(String uncPrefix, String localDir) {}
}
