package com.example.backend.service;

import com.example.backend.config.MediaProperties;
import com.example.backend.entity.MovieInfo;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.exception.UnsupportedMediaFormatException;
import com.example.backend.repository.MovieInfoRepository;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.ResourceRegion;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MovieStreamService {

    private static final Set<String> SUPPORTED_EXTENSIONS = Set.of(".mp4", ".m4v");
    private static final MediaType VIDEO_MP4 = MediaType.valueOf("video/mp4");

    private final MovieInfoRepository movieInfoRepository;
    private final MediaProperties mediaProperties;

    public MovieStreamService(
            MovieInfoRepository movieInfoRepository, MediaProperties mediaProperties) {
        this.movieInfoRepository = movieInfoRepository;
        this.mediaProperties = mediaProperties;
    }

    @Transactional(readOnly = true)
    public StreamResult prepareStream(Long id, HttpHeaders requestHeaders) {
        MovieInfo movie =
                movieInfoRepository
                        .findById(id)
                        .orElseThrow(
                                () -> new ResourceNotFoundException("指定された動画が見つかりません。id=" + id));

        String rawPath = movie.getPath();
        if (rawPath == null || rawPath.isBlank()) {
            throw new ResourceNotFoundException("動画のファイルパスが未設定です。id=" + id);
        }

        validateSupportedExtension(rawPath);
        Path localPath = resolveLocalPath(rawPath);
        if (!Files.isRegularFile(localPath) || !Files.isReadable(localPath)) {
            throw new ResourceNotFoundException("動画ファイルが見つからないか読み取れません。マウント設定を確認してください。id=" + id);
        }

        Resource resource = new FileSystemResource(localPath);
        ResourceRegion region = buildResourceRegion(resource, requestHeaders);
        return new StreamResult(region, VIDEO_MP4);
    }

    private void validateSupportedExtension(String rawPath) {
        String lower = rawPath.trim().toLowerCase(Locale.ROOT);
        for (String ext : SUPPORTED_EXTENSIONS) {
            if (lower.endsWith(ext)) {
                return;
            }
        }
        throw new UnsupportedMediaFormatException(
                "この動画形式はブラウザ直接ストリーミングに対応していません（.mp4 / .m4v のみ対応）。VLC で再生してください。");
    }

    Path resolveLocalPath(String rawPath) {
        String normalizedInput = normalizeSlashes(rawPath.trim());
        String lowerInput = normalizedInput.toLowerCase(Locale.ROOT);

        for (MediaProperties.PathMapping mapping : mediaProperties.getPathMappings()) {
            if (mapping.uncPrefix() == null
                    || mapping.uncPrefix().isBlank()
                    || mapping.localDir() == null
                    || mapping.localDir().isBlank()) {
                continue;
            }
            String sourcePrefix = trimTrailingSlash(normalizeSlashes(mapping.uncPrefix().trim()));
            String lowerPrefix = sourcePrefix.toLowerCase(Locale.ROOT);
            if (lowerInput.startsWith(lowerPrefix + "/")) {
                String relative = normalizedInput.substring(sourcePrefix.length() + 1);
                Path baseDir = Path.of(mapping.localDir().trim()).toAbsolutePath().normalize();
                Path resolved = baseDir.resolve(relative).normalize();
                if (!resolved.startsWith(baseDir)) {
                    throw new ResourceNotFoundException("不正な動画パスです。");
                }
                return resolved;
            }
        }

        throw new ResourceNotFoundException("動画パスに対応するメディアマウント設定が見つかりません。");
    }

    private ResourceRegion buildResourceRegion(Resource resource, HttpHeaders headers) {
        long contentLength;
        try {
            contentLength = resource.contentLength();
        } catch (IOException ex) {
            throw new ResourceNotFoundException("動画ファイルのサイズ取得に失敗しました。");
        }
        if (contentLength <= 0L) {
            return new ResourceRegion(resource, 0L, 0L);
        }

        long chunkSize = mediaProperties.getChunkSizeBytes();
        List<HttpRange> ranges = headers != null ? headers.getRange() : List.of();
        if (ranges.isEmpty()) {
            long rangeLength = Math.min(chunkSize, contentLength);
            return new ResourceRegion(resource, 0L, rangeLength);
        }
        HttpRange range = ranges.get(0);
        long start = range.getRangeStart(contentLength);
        long end = range.getRangeEnd(contentLength);
        long rangeLength = Math.min(chunkSize, end - start + 1L);
        return new ResourceRegion(resource, start, rangeLength);
    }

    private String normalizeSlashes(String value) {
        return value.replace('\\', '/');
    }

    private String trimTrailingSlash(String value) {
        int end = value.length();
        while (end > 0 && value.charAt(end - 1) == '/') {
            end--;
        }
        return value.substring(0, end);
    }

    public record StreamResult(ResourceRegion region, MediaType contentType) {}
}
