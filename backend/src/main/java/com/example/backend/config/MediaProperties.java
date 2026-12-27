package com.example.backend.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.media")
public class MediaProperties {

    private static final long DEFAULT_CHUNK_SIZE_BYTES = 2L * 1024L * 1024L;

    private final List<PathMapping> pathMappings;
    private final long chunkSizeBytes;

    public MediaProperties(List<PathMapping> pathMappings, Long chunkSizeBytes) {
        this.pathMappings = pathMappings == null ? List.of() : List.copyOf(pathMappings);
        this.chunkSizeBytes =
                (chunkSizeBytes == null || chunkSizeBytes <= 0)
                        ? DEFAULT_CHUNK_SIZE_BYTES
                        : chunkSizeBytes;
    }

    public List<PathMapping> getPathMappings() {
        return pathMappings;
    }

    public long getChunkSizeBytes() {
        return chunkSizeBytes;
    }

    public record PathMapping(String uncPrefix, String localDir) {}
}
