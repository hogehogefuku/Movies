package com.example.backend.service;

import com.example.backend.config.MediaProperties;
import com.example.backend.entity.MovieInfo;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.exception.TranscoderUnavailableException;
import com.example.backend.exception.UnsupportedMediaFormatException;
import com.example.backend.repository.MovieInfoRepository;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.ResourceRegion;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpRange;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

@Service
public class MovieStreamService {

    private static final Logger LOG = LoggerFactory.getLogger(MovieStreamService.class);
    private static final Set<String> DIRECT_STREAM_EXTENSIONS = Set.of(".mp4", ".m4v");
    private static final Set<String> TRANSCODABLE_EXTENSIONS =
            Set.of(".wmv", ".avi", ".mp4", ".m4v", ".mkv", ".mov", ".flv", ".mpg", ".mpeg");
    private static final MediaType VIDEO_MP4 = MediaType.valueOf("video/mp4");
    private static final int STREAM_BUFFER_SIZE = 16384;

    private final MovieInfoRepository movieInfoRepository;
    private final MediaProperties mediaProperties;

    public MovieStreamService(
            MovieInfoRepository movieInfoRepository, MediaProperties mediaProperties) {
        this.movieInfoRepository = movieInfoRepository;
        this.mediaProperties = mediaProperties;
    }

    @Transactional(readOnly = true)
    public StreamResult prepareStream(Long id, HttpHeaders requestHeaders) {
        Path localPath =
                resolveExistingVideoFile(
                        id,
                        DIRECT_STREAM_EXTENSIONS,
                        "この動画形式はブラウザ直接ストリーミングに対応していません（.mp4 / .m4v のみ対応）。変換再生または VLC を利用してください。");

        Resource resource = new FileSystemResource(localPath);
        List<HttpRange> ranges = requestHeaders != null ? requestHeaders.getRange() : List.of();
        if (ranges.isEmpty()) {
            return new StreamResult(resource, null, VIDEO_MP4);
        }
        ResourceRegion region = buildResourceRegion(resource, ranges.get(0));
        return new StreamResult(resource, region, VIDEO_MP4);
    }

    @Transactional(readOnly = true)
    public TranscodeResult prepareTranscode(Long id, long startSeconds) {
        Path localPath =
                resolveExistingVideoFile(
                        id, TRANSCODABLE_EXTENSIONS, "この動画形式はリアルタイム変換ストリーミングに対応していません。");

        List<String> command = buildFfmpegCommand(localPath, Math.max(0L, startSeconds));
        Process process = startProcess(command);
        StreamingResponseBody body = outputStream -> pipeProcessOutput(process, outputStream);
        return new TranscodeResult(body, VIDEO_MP4);
    }

    List<String> buildFfmpegCommand(Path localPath, long startSeconds) {
        List<String> command = new ArrayList<>();
        command.add(mediaProperties.getFfmpegPath());
        command.add("-hide_banner");
        command.add("-loglevel");
        command.add("error");
        command.add("-probesize");
        command.add("1000000");
        command.add("-analyzeduration");
        command.add("1000000");
        command.add("-fflags");
        command.add("+nobuffer+genpts");
        if (startSeconds > 0L) {
            command.add("-noaccurate_seek");
            command.add("-ss");
            command.add(String.valueOf(startSeconds));
        }
        command.add("-i");
        command.add(localPath.toString());
        command.add("-map");
        command.add("0:v:0");
        command.add("-map");
        command.add("0:a:0?");
        command.add("-c:v");
        command.add("libx264");
        command.add("-preset");
        command.add(mediaProperties.getFfmpegPreset());
        command.add("-tune");
        command.add("zerolatency");
        command.add("-g");
        command.add("30");
        command.add("-crf");
        command.add(String.valueOf(mediaProperties.getFfmpegCrf()));
        command.add("-pix_fmt");
        command.add("yuv420p");
        command.add("-c:a");
        command.add("aac");
        command.add("-b:a");
        command.add("128k");
        command.add("-ac");
        command.add("2");
        command.add("-ar");
        command.add("44100");
        command.add("-movflags");
        command.add("frag_keyframe+empty_moov+default_base_moof");
        command.add("-frag_duration");
        command.add("500000");
        command.add("-flush_packets");
        command.add("1");
        command.add("-f");
        command.add("mp4");
        command.add("pipe:1");
        return command;
    }

    Process startProcess(List<String> command) {
        try {
            ProcessBuilder builder = new ProcessBuilder(command);
            builder.redirectError(ProcessBuilder.Redirect.DISCARD);
            return builder.start();
        } catch (IOException ex) {
            LOG.warn("Failed to start FFmpeg process: {}", ex.getMessage());
            throw new TranscoderUnavailableException(
                    "FFmpeg を起動できませんでした。FFmpeg の配置および MEDIA_FFMPEG_PATH 設定を確認してください。", ex);
        }
    }

    void pipeProcessOutput(Process process, OutputStream outputStream) {
        byte[] buffer = new byte[STREAM_BUFFER_SIZE];
        try (InputStream stdout = process.getInputStream()) {
            int bytesRead;
            while ((bytesRead = stdout.read(buffer)) != -1) {
                outputStream.write(buffer, 0, bytesRead);
                outputStream.flush();
            }
        } catch (IOException ex) {
            LOG.debug("Transcode stream closed by client: {}", ex.getMessage());
        } finally {
            destroyProcessQuietly(process);
        }
    }

    private void destroyProcessQuietly(Process process) {
        process.destroy();
        if (!process.isAlive()) {
            return;
        }
        try {
            process.waitFor(500L, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
        }
        if (process.isAlive()) {
            process.destroyForcibly();
        }
    }

    Path resolveExistingVideoFile(
            Long id, Set<String> allowedExtensions, String unsupportedMessage) {
        MovieInfo movie =
                movieInfoRepository
                        .findById(id)
                        .orElseThrow(
                                () -> new ResourceNotFoundException("指定された動画が見つかりません。id=" + id));

        String rawPath = movie.getPath();
        if (rawPath == null || rawPath.isBlank()) {
            throw new ResourceNotFoundException("動画のファイルパスが未設定です。id=" + id);
        }

        validateSupportedExtension(rawPath, allowedExtensions, unsupportedMessage);
        Path localPath = resolveLocalPath(rawPath);
        if (!Files.isRegularFile(localPath) || !Files.isReadable(localPath)) {
            throw new ResourceNotFoundException("動画ファイルが見つからないか読み取れません。マウント設定を確認してください。id=" + id);
        }
        return localPath;
    }

    private void validateSupportedExtension(
            String rawPath, Set<String> allowedExtensions, String message) {
        String lower = rawPath.trim().toLowerCase(Locale.ROOT);
        for (String ext : allowedExtensions) {
            if (lower.endsWith(ext)) {
                return;
            }
        }
        throw new UnsupportedMediaFormatException(message);
    }

    Path resolvePathWithMapping(String rawDir) {
        String normalizedInput = trimTrailingSlash(normalizeSlashes(rawDir.trim()));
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
            Path baseDir = Path.of(mapping.localDir().trim()).toAbsolutePath().normalize();
            if (lowerInput.equals(lowerPrefix)) {
                return baseDir;
            }
            if (lowerInput.startsWith(lowerPrefix + "/")) {
                String relative = normalizedInput.substring(sourcePrefix.length() + 1);
                Path resolved = baseDir.resolve(relative).normalize();
                if (!resolved.startsWith(baseDir)) {
                    throw new ResourceNotFoundException("不正なフォルダパスです。");
                }
                return resolved;
            }
        }

        return Path.of(rawDir.trim()).toAbsolutePath().normalize();
    }

    Path resolveDirectoryPath(String rawDir) {
        Path resolved = resolvePathWithMapping(rawDir);
        if (Files.isDirectory(resolved)) {
            return resolved;
        }
        throw new ResourceNotFoundException("静止画フォルダのマウント設定またはパスが見つかりません。");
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

    private ResourceRegion buildResourceRegion(Resource resource, HttpRange range) {
        long contentLength;
        try {
            contentLength = resource.contentLength();
        } catch (IOException ex) {
            throw new ResourceNotFoundException("動画ファイルのサイズ取得に失敗しました。");
        }
        if (contentLength <= 0L) {
            return new ResourceRegion(resource, 0L, 0L);
        }

        long start = range.getRangeStart(contentLength);
        long end = range.getRangeEnd(contentLength);
        long rangeLength = Math.max(0L, end - start + 1L);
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

    public record StreamResult(Resource resource, ResourceRegion region, MediaType contentType) {
        public boolean isPartial() {
            return region != null;
        }
    }

    public record TranscodeResult(StreamingResponseBody body, MediaType contentType) {}
}
