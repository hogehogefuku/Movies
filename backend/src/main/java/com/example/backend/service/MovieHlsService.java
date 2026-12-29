package com.example.backend.service;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.MovieStreamInfoResponse;
import com.example.backend.entity.MovieInfo;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.exception.TranscoderUnavailableException;
import com.example.backend.repository.MovieInfoRepository;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@Service
public class MovieHlsService {

    private static final Logger LOG = LoggerFactory.getLogger(MovieHlsService.class);
    private static final Set<String> DIRECT_CANDIDATE_EXTENSIONS = Set.of(".mp4", ".m4v");
    private static final Set<String> HLS_EXTENSIONS =
            Set.of(".wmv", ".avi", ".mp4", ".m4v", ".mkv", ".mov", ".flv", ".mpg", ".mpeg");
    private static final Pattern SEGMENT_NAME_PATTERN = Pattern.compile("^seg_[0-9]{5}\\.ts$");
    private static final long PLAYLIST_WAIT_TIMEOUT_MS = 15_000L;
    private static final long PLAYLIST_POLL_INTERVAL_MS = 150L;
    private static final long FFPROBE_TIMEOUT_SECONDS = 5L;
    private static final int MIN_INITIAL_SEGMENTS = 2;

    private final MovieInfoRepository movieInfoRepository;
    private final MovieStreamService movieStreamService;
    private final MediaProperties mediaProperties;
    private final Clock clock;
    private final JsonMapper jsonMapper;
    private final ConcurrentHashMap<HlsSessionKey, HlsSession> sessions = new ConcurrentHashMap<>();

    public MovieHlsService(
            MovieInfoRepository movieInfoRepository,
            MovieStreamService movieStreamService,
            MediaProperties mediaProperties,
            Clock clock) {
        this.movieInfoRepository = movieInfoRepository;
        this.movieStreamService = movieStreamService;
        this.mediaProperties = mediaProperties;
        this.clock = clock;
        this.jsonMapper = JsonMapper.builder().build();
    }

    @Transactional(readOnly = true)
    public MovieStreamInfoResponse inspectStreamInfo(Long id) {
        MovieInfo movie =
                movieInfoRepository
                        .findById(id)
                        .orElseThrow(
                                () -> new ResourceNotFoundException("指定された動画が見つかりません。id=" + id));

        String rawPath = movie.getPath();
        if (rawPath == null || rawPath.isBlank()) {
            throw new ResourceNotFoundException("動画のファイルパスが未設定です。id=" + id);
        }

        String lower = rawPath.trim().toLowerCase(Locale.ROOT);
        if (matchesAnyExtension(lower, DIRECT_CANDIDATE_EXTENSIONS)) {
            Path localPath =
                    movieStreamService.resolveExistingVideoFile(
                            id, DIRECT_CANDIDATE_EXTENSIONS, "対応していない動画形式です。");
            ProbeInfo probe = probeMedia(localPath);
            return decideModeForMp4(id, probe);
        }

        if (matchesAnyExtension(lower, HLS_EXTENSIONS)) {
            movieStreamService.resolveExistingVideoFile(id, HLS_EXTENSIONS, "対応していない動画形式です。");
            return new MovieStreamInfoResponse(
                    id, "hls-transcode", null, null, null, "HLS 変換ストリーミング（iPad / PC 対応）で再生します。");
        }

        return new MovieStreamInfoResponse(
                id, "unsupported", null, null, null, "ブラウザストリーミング非対応の形式です。VLC で再生してください。");
    }

    MovieStreamInfoResponse decideModeForMp4(Long id, ProbeInfo probe) {
        if (probe == null) {
            return new MovieStreamInfoResponse(id, "direct", null, null, null, "直接ストリーミングで再生します。");
        }
        boolean videoH264Compatible =
                "h264".equals(probe.videoCodec())
                        && (probe.pixFmt() == null
                                || probe.pixFmt().isBlank()
                                || "yuv420p".equals(probe.pixFmt()));
        boolean audioAacStereoCompatible =
                probe.audioCodec() == null
                        || ("aac".equals(probe.audioCodec())
                                && (probe.audioChannels() == null || probe.audioChannels() <= 2));

        if (videoH264Compatible && audioAacStereoCompatible) {
            return new MovieStreamInfoResponse(
                    id,
                    "direct",
                    probe.videoCodec(),
                    probe.audioCodec(),
                    probe.audioChannels(),
                    "iPad / PC 互換形式のため直接ストリーミングで再生します。");
        }
        if (videoH264Compatible) {
            return new MovieStreamInfoResponse(
                    id,
                    "hls-audio-only",
                    probe.videoCodec(),
                    probe.audioCodec(),
                    probe.audioChannels(),
                    "音声形式（" + probe.audioCodec() + "）を iPad 互換 AAC ステレオへ変換して再生します（映像は無劣化コピー）。");
        }
        return new MovieStreamInfoResponse(
                id,
                "hls-transcode",
                probe.videoCodec(),
                probe.audioCodec(),
                probe.audioChannels(),
                "映像形式（" + probe.videoCodec() + "）を互換形式へ変換して再生します。");
    }

    @Transactional(readOnly = true)
    public String getPlaylist(Long id, String modeParam, long startSeconds) {
        HlsMode mode = parseMode(modeParam);
        long safeStart = Math.max(0L, startSeconds);
        Path localPath =
                movieStreamService.resolveExistingVideoFile(
                        id, HLS_EXTENSIONS, "この動画形式は HLS ストリーミングに対応していません。");

        HlsSessionKey key = new HlsSessionKey(id, mode, safeStart);
        HlsSession session = getOrStartSession(key, localPath);
        session.touch(clock.instant());
        try {
            return waitForPlaylistReady(session);
        } catch (ResourceNotFoundException ex) {
            if (sessions.remove(key, session)) {
                destroySession(session);
            }
            throw ex;
        }
    }

    public Resource getSegment(Long id, String modeParam, long startSeconds, String segmentName) {
        if (segmentName == null || !SEGMENT_NAME_PATTERN.matcher(segmentName).matches()) {
            throw new ResourceNotFoundException("不正な HLS セグメント名です。");
        }
        HlsMode mode = parseMode(modeParam);
        HlsSessionKey key = new HlsSessionKey(id, mode, Math.max(0L, startSeconds));
        HlsSession session = sessions.get(key);
        if (session == null) {
            throw new ResourceNotFoundException("HLS セッションが見つかりません。再度再生を開始してください。");
        }
        session.touch(clock.instant());
        Path segmentPath = session.directory().resolve(segmentName).normalize();
        if (!segmentPath.startsWith(session.directory()) || !Files.isRegularFile(segmentPath)) {
            throw new ResourceNotFoundException("HLS セグメントが見つかりません。");
        }
        return new FileSystemResource(segmentPath);
    }

    private HlsSession getOrStartSession(HlsSessionKey key, Path localPath) {
        HlsSession existing = sessions.get(key);
        if (existing != null && Files.isDirectory(existing.directory())) {
            return existing;
        }
        evictOtherSessionsForMovie(key.movieId(), key);
        Path sessionDir = createSessionDirectory(key);
        List<String> command =
                buildHlsCommand(localPath, sessionDir, key.mode(), key.startSeconds());
        Process process = startFfmpegProcess(command);
        HlsSession created = new HlsSession(sessionDir, process, clock.instant());
        HlsSession raced = sessions.putIfAbsent(key, created);
        if (raced != null) {
            destroySession(created);
            return raced;
        }
        return created;
    }

    private void evictOtherSessionsForMovie(Long movieId, HlsSessionKey keepKey) {
        for (Map.Entry<HlsSessionKey, HlsSession> entry : sessions.entrySet()) {
            HlsSessionKey key = entry.getKey();
            if (key.movieId().equals(movieId) && !key.equals(keepKey)) {
                HlsSession removed = sessions.remove(key);
                if (removed != null) {
                    destroySession(removed);
                }
            }
        }
    }

    private Path createSessionDirectory(HlsSessionKey key) {
        try {
            Path cacheRoot = Path.of(mediaProperties.getHlsCacheDir()).toAbsolutePath().normalize();
            Files.createDirectories(cacheRoot);
            String dirName =
                    "m"
                            + key.movieId()
                            + "_"
                            + key.mode().wireName()
                            + "_"
                            + key.startSeconds()
                            + "_"
                            + UUID.randomUUID().toString().substring(0, 8);
            return Files.createDirectories(cacheRoot.resolve(dirName));
        } catch (IOException ex) {
            throw new TranscoderUnavailableException("HLS 一時ディレクトリの作成に失敗しました。", ex);
        }
    }

    private String waitForPlaylistReady(HlsSession session) {
        Path playlistPath = session.directory().resolve("index.m3u8");
        long deadline = System.currentTimeMillis() + PLAYLIST_WAIT_TIMEOUT_MS;
        String latestValidContent = null;
        while (System.currentTimeMillis() < deadline) {
            if (Files.isRegularFile(playlistPath)) {
                try {
                    String content = Files.readString(playlistPath, StandardCharsets.UTF_8);
                    int segCount = countSegments(content);
                    if (segCount >= MIN_INITIAL_SEGMENTS
                            || (segCount >= 1 && content.contains("#EXT-X-ENDLIST"))) {
                        return content;
                    }
                    if (segCount >= 1) {
                        latestValidContent = content;
                    }
                } catch (IOException ex) {
                    LOG.debug("Retrying playlist read: {}", ex.getMessage());
                }
            }
            if (!session.process().isAlive()) {
                break;
            }
            try {
                Thread.sleep(PLAYLIST_POLL_INTERVAL_MS);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                break;
            }
        }
        if (Files.isRegularFile(playlistPath)) {
            try {
                String content = Files.readString(playlistPath, StandardCharsets.UTF_8);
                if (countSegments(content) >= 1) {
                    return content;
                }
            } catch (IOException ex) {
                LOG.debug("Final playlist read failed: {}", ex.getMessage());
            }
        }
        if (latestValidContent != null) {
            return latestValidContent;
        }
        throw new ResourceNotFoundException("HLS プレイリストの生成に失敗しました。動画ファイルまたは FFmpeg 設定を確認してください。");
    }

    private int countSegments(String playlist) {
        int count = 0;
        int idx = 0;
        while ((idx = playlist.indexOf("#EXTINF:", idx)) != -1) {
            count++;
            idx += "#EXTINF:".length();
        }
        return count;
    }

    List<String> buildHlsCommand(Path localPath, Path outputDir, HlsMode mode, long startSeconds) {
        int segSec = mediaProperties.getHlsSegmentSeconds();
        List<String> command = new ArrayList<>();
        command.add(mediaProperties.getFfmpegPath());
        command.add("-hide_banner");
        command.add("-loglevel");
        command.add("error");
        command.add("-probesize");
        command.add("2000000");
        command.add("-analyzeduration");
        command.add("2000000");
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
        if (mode == HlsMode.AUDIO) {
            command.add("-c:v");
            command.add("copy");
        } else {
            command.add("-c:v");
            command.add("libx264");
            command.add("-preset");
            command.add(mediaProperties.getFfmpegPreset());
            command.add("-crf");
            command.add(String.valueOf(mediaProperties.getFfmpegCrf()));
            command.add("-maxrate");
            command.add("4000k");
            command.add("-bufsize");
            command.add("8000k");
            command.add("-pix_fmt");
            command.add("yuv420p");
            command.add("-g");
            command.add(String.valueOf(segSec * 30));
            command.add("-keyint_min");
            command.add(String.valueOf(segSec * 30));
            command.add("-sc_threshold");
            command.add("0");
            command.add("-force_key_frames");
            command.add("expr:gte(t,n_forced*" + segSec + ")");
        }
        command.add("-c:a");
        command.add("aac");
        command.add("-b:a");
        command.add("128k");
        command.add("-ac");
        command.add("2");
        command.add("-ar");
        command.add("44100");
        command.add("-af");
        command.add("aresample=async=1:first_pts=0");
        command.add("-avoid_negative_ts");
        command.add("make_zero");
        command.add("-f");
        command.add("hls");
        command.add("-hls_time");
        command.add(String.valueOf(segSec));
        command.add("-hls_list_size");
        command.add("0");
        command.add("-hls_playlist_type");
        command.add("event");
        command.add("-hls_segment_type");
        command.add("mpegts");
        command.add("-hls_flags");
        command.add("independent_segments+temp_file");
        command.add("-hls_segment_filename");
        command.add(outputDir.resolve("seg_%05d.ts").toString());
        command.add(outputDir.resolve("index.m3u8").toString());
        return command;
    }

    ProbeInfo probeMedia(Path localPath) {
        List<String> command =
                List.of(
                        mediaProperties.getFfprobePath(),
                        "-v",
                        "error",
                        "-show_entries",
                        "stream=codec_type,codec_name,channels,pix_fmt",
                        "-of",
                        "json",
                        localPath.toString());
        Process process = null;
        try {
            ProcessBuilder builder = new ProcessBuilder(command);
            builder.redirectError(ProcessBuilder.Redirect.DISCARD);
            process = builder.start();
            String output;
            try (InputStream stdout = process.getInputStream()) {
                output = new String(stdout.readAllBytes(), StandardCharsets.UTF_8);
            }
            boolean finished = process.waitFor(FFPROBE_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            if (!finished || process.exitValue() != 0) {
                LOG.debug("ffprobe did not complete cleanly for {}", localPath.getFileName());
                return null;
            }
            return parseProbeJson(output);
        } catch (IOException ex) {
            LOG.debug("ffprobe unavailable: {}", ex.getMessage());
            return null;
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            return null;
        } finally {
            if (process != null) {
                destroyProcessQuietly(process);
            }
        }
    }

    ProbeInfo parseProbeJson(String json) {
        if (json == null || json.isBlank()) {
            return null;
        }
        try {
            JsonNode root = jsonMapper.readTree(json);
            JsonNode streams = root.get("streams");
            if (streams == null || !streams.isArray()) {
                return null;
            }
            String videoCodec = null;
            String pixFmt = null;
            String audioCodec = null;
            Integer audioChannels = null;

            for (JsonNode stream : streams) {
                String type = textOrNull(stream.get("codec_type"));
                if ("video".equals(type) && videoCodec == null) {
                    videoCodec = lowerOrNull(textOrNull(stream.get("codec_name")));
                    pixFmt = lowerOrNull(textOrNull(stream.get("pix_fmt")));
                } else if ("audio".equals(type) && audioCodec == null) {
                    audioCodec = lowerOrNull(textOrNull(stream.get("codec_name")));
                    JsonNode channelsNode = stream.get("channels");
                    if (channelsNode != null && channelsNode.isInt()) {
                        audioChannels = channelsNode.asInt();
                    }
                }
            }
            return new ProbeInfo(videoCodec, pixFmt, audioCodec, audioChannels);
        } catch (Exception ex) {
            LOG.debug("Failed to parse ffprobe JSON: {}", ex.getMessage());
            return null;
        }
    }

    HlsMode parseMode(String modeParam) {
        if ("audio".equalsIgnoreCase(modeParam)) {
            return HlsMode.AUDIO;
        }
        if ("full".equalsIgnoreCase(modeParam)) {
            return HlsMode.FULL;
        }
        throw new InvalidRangeException("不正な HLS モードです（audio または full を指定してください）。");
    }

    @Scheduled(fixedDelay = 300_000L)
    public void cleanupExpiredSessions() {
        Instant cutoff =
                clock.instant()
                        .minus(Duration.ofMinutes(mediaProperties.getHlsSessionTtlMinutes()));
        for (Map.Entry<HlsSessionKey, HlsSession> entry : sessions.entrySet()) {
            if (entry.getValue().lastAccessedAt().isBefore(cutoff)) {
                HlsSession removed = sessions.remove(entry.getKey());
                if (removed != null) {
                    destroySession(removed);
                }
            }
        }
    }

    @PreDestroy
    public void shutdownAllSessions() {
        for (HlsSessionKey key : new ArrayList<>(sessions.keySet())) {
            HlsSession removed = sessions.remove(key);
            if (removed != null) {
                destroySession(removed);
            }
        }
    }

    private Process startFfmpegProcess(List<String> command) {
        try {
            ProcessBuilder builder = new ProcessBuilder(command);
            builder.redirectError(ProcessBuilder.Redirect.DISCARD);
            builder.redirectOutput(ProcessBuilder.Redirect.DISCARD);
            return builder.start();
        } catch (IOException ex) {
            LOG.warn("Failed to start FFmpeg HLS process: {}", ex.getMessage());
            throw new TranscoderUnavailableException(
                    "FFmpeg を起動できませんでした。FFmpeg の配置および MEDIA_FFMPEG_PATH 設定を確認してください。", ex);
        }
    }

    private void destroySession(HlsSession session) {
        destroyProcessQuietly(session.process());
        deleteDirectoryQuietly(session.directory());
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

    private void deleteDirectoryQuietly(Path dir) {
        if (dir == null || !Files.exists(dir)) {
            return;
        }
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder())
                    .forEach(
                            path -> {
                                try {
                                    Files.deleteIfExists(path);
                                } catch (IOException ex) {
                                    LOG.debug(
                                            "Failed to delete temp HLS file: {}", ex.getMessage());
                                }
                            });
        } catch (IOException ex) {
            LOG.debug("Failed to walk HLS dir for cleanup: {}", ex.getMessage());
        }
    }

    private boolean matchesAnyExtension(String lowerPath, Set<String> extensions) {
        for (String ext : extensions) {
            if (lowerPath.endsWith(ext)) {
                return true;
            }
        }
        return false;
    }

    private String textOrNull(JsonNode node) {
        return node == null || node.isNull() ? null : node.asString();
    }

    private String lowerOrNull(String value) {
        return value == null ? null : value.trim().toLowerCase(Locale.ROOT);
    }

    enum HlsMode {
        AUDIO("audio"),
        FULL("full");

        private final String wireName;

        HlsMode(String wireName) {
            this.wireName = wireName;
        }

        String wireName() {
            return wireName;
        }
    }

    record HlsSessionKey(Long movieId, HlsMode mode, long startSeconds) {}

    record ProbeInfo(String videoCodec, String pixFmt, String audioCodec, Integer audioChannels) {}

    static final class HlsSession {
        private final Path directory;
        private final Process process;
        private volatile Instant lastAccessedAt;

        HlsSession(Path directory, Process process, Instant createdAt) {
            this.directory = directory;
            this.process = process;
            this.lastAccessedAt = createdAt;
        }

        Path directory() {
            return directory;
        }

        Process process() {
            return process;
        }

        Instant lastAccessedAt() {
            return lastAccessedAt;
        }

        void touch(Instant now) {
            this.lastAccessedAt = now;
        }
    }
}
