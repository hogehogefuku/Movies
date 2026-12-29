package com.example.backend.service;

import com.example.backend.dto.ThumbnailFailureResponse;
import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Date;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class ThumbnailFailureService {

    private static final Logger LOG = LoggerFactory.getLogger(ThumbnailFailureService.class);
    private static final int MAX_REASON_LENGTH = 500;
    private static final String CREATE_TABLE_SQL =
            """
            CREATE TABLE IF NOT EXISTS public.thumbnail_failure (
                uid        VARCHAR(128) PRIMARY KEY,
                reason     VARCHAR(500) NOT NULL,
                fail_count INTEGER      NOT NULL DEFAULT 1,
                failed_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
            )
            """;

    private final JdbcTemplate jdbcTemplate;
    private final MovieStreamService movieStreamService;
    private final Clock clock;

    public ThumbnailFailureService(
            JdbcTemplate jdbcTemplate, MovieStreamService movieStreamService, Clock clock) {
        this.jdbcTemplate = jdbcTemplate;
        this.movieStreamService = movieStreamService;
        this.clock = clock;
    }

    @PostConstruct
    public void ensureTableExists() {
        try {
            jdbcTemplate.execute(CREATE_TABLE_SQL);
        } catch (Exception ex) {
            LOG.warn("Failed to ensure public.thumbnail_failure table: {}", ex.getMessage());
        }
    }

    public Set<String> findAllFailedUids() {
        List<String> uids =
                jdbcTemplate.query(
                        "SELECT uid FROM public.thumbnail_failure",
                        (rs, rowNum) -> rs.getString(1));
        return new HashSet<>(uids);
    }

    public void recordFailure(String uid, String reason) {
        if (uid == null || uid.isBlank()) {
            return;
        }
        String normalizedReason = normalizeReason(reason);
        Timestamp now = Timestamp.from(clock.instant());
        jdbcTemplate.update(
                """
                INSERT INTO public.thumbnail_failure (uid, reason, fail_count, failed_at)
                VALUES (?, ?, 1, ?)
                ON CONFLICT (uid)
                DO UPDATE SET
                    reason = EXCLUDED.reason,
                    fail_count = public.thumbnail_failure.fail_count + 1,
                    failed_at = EXCLUDED.failed_at
                """,
                uid,
                normalizedReason,
                now);
    }

    public void removeFailure(String uid) {
        if (uid == null || uid.isBlank()) {
            return;
        }
        jdbcTemplate.update("DELETE FROM public.thumbnail_failure WHERE uid = ?", uid);
    }

    public void removeFailures(Collection<String> uids) {
        if (uids == null || uids.isEmpty()) {
            return;
        }
        for (String uid : uids) {
            removeFailure(uid);
        }
    }

    public int clearAllFailures() {
        return jdbcTemplate.update("DELETE FROM public.thumbnail_failure");
    }

    public List<ThumbnailFailureResponse> listFailures() {
        return jdbcTemplate.query(
                """
                SELECT
                    m.id,
                    f.uid,
                    m.title,
                    m.path,
                    m.duration,
                    m.createdate,
                    COALESCE(s.access_count, 0) AS access_count,
                    COALESCE(s.favorite_level, 0) AS favorite_level,
                    f.reason,
                    f.fail_count,
                    f.failed_at
                FROM public.thumbnail_failure f
                INNER JOIN public.movieinfo m ON m.uid = f.uid
                LEFT JOIN public.movie_stats s ON s.uid = f.uid
                ORDER BY f.failed_at DESC, m.id DESC
                """,
                (rs, rowNum) -> {
                    String path = rs.getString("path");
                    String title = rs.getString("title");
                    Date sqlDate = rs.getDate("createdate");
                    LocalDate createdate = sqlDate != null ? sqlDate.toLocalDate() : null;
                    Timestamp ts = rs.getTimestamp("failed_at");
                    Instant failedAt = ts != null ? ts.toInstant() : null;
                    int rawDuration = rs.getInt("duration");
                    Integer duration = rs.wasNull() ? null : rawDuration;
                    return new ThumbnailFailureResponse(
                            rs.getLong("id"),
                            rs.getString("uid"),
                            title,
                            path,
                            extractExtension(path != null ? path : title),
                            duration,
                            createdate,
                            rs.getInt("access_count"),
                            rs.getInt("favorite_level"),
                            resolveFileSizeQuietly(path),
                            rs.getString("reason"),
                            rs.getInt("fail_count"),
                            failedAt);
                });
    }

    private String normalizeReason(String raw) {
        if (raw == null || raw.isBlank()) {
            return "フレーム抽出に失敗しました";
        }
        String trimmed = raw.trim();
        return trimmed.length() > MAX_REASON_LENGTH
                ? trimmed.substring(0, MAX_REASON_LENGTH)
                : trimmed;
    }

    private String extractExtension(String text) {
        if (text == null) {
            return "";
        }
        int dot = text.lastIndexOf('.');
        if (dot < 0 || dot == text.length() - 1) {
            return "";
        }
        String ext = text.substring(dot + 1).toLowerCase(Locale.ROOT);
        return ext.length() <= 5 ? ext : "";
    }

    private Long resolveFileSizeQuietly(String uncPath) {
        if (uncPath == null || uncPath.isBlank()) {
            return null;
        }
        try {
            Path local = movieStreamService.resolveLocalPath(uncPath);
            if (Files.isRegularFile(local)) {
                return Files.size(local);
            }
        } catch (RuntimeException | IOException ignored) {
            // ignore inaccessible path
        }
        return null;
    }
}
