package com.example.backend.service;

import com.example.backend.dto.MoviePlayHistoryItem;
import jakarta.annotation.PostConstruct;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

@Service
public class MoviePlayHistoryService {

    public static final int MAX_HISTORY = 100;

    private static final Logger LOG = LoggerFactory.getLogger(MoviePlayHistoryService.class);
    private static final Set<String> ALLOWED_SOURCES =
            Set.of("vlc", "stream", "vlc6", "grid", "scenario", "random");
    private static final String CREATE_TABLE_SQL =
            """
            CREATE TABLE IF NOT EXISTS public.movie_play_history (
                id        BIGSERIAL    PRIMARY KEY,
                uid       VARCHAR(128) NOT NULL,
                source    VARCHAR(32)  NOT NULL DEFAULT 'vlc',
                played_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
            )
            """;
    private static final String CREATE_INDEX_SQL =
            """
            CREATE INDEX IF NOT EXISTS idx_movie_play_history_played_at
                ON public.movie_play_history (played_at DESC, id DESC)
            """;
    private static final String LIST_HISTORY_SQL =
            """
            SELECT
                h.id AS history_id,
                m.id AS movie_id,
                h.uid,
                m.title,
                m.path,
                m.duration,
                COALESCE(s.access_count, 0) AS access_count,
                COALESCE(s.favorite_level, 0) AS favorite_level,
                h.source,
                h.played_at
            FROM public.movie_play_history h
            INNER JOIN public.movieinfo m ON m.uid = h.uid
            LEFT JOIN public.movie_stats s ON s.uid = h.uid
            ORDER BY h.played_at DESC, h.id DESC
            LIMIT ?
            """;
    private static final String INSERT_SQL =
            """
            INSERT INTO public.movie_play_history (uid, source, played_at)
            VALUES (?, ?, ?)
            """;
    private static final String TRIM_SQL =
            """
            DELETE FROM public.movie_play_history
            WHERE id NOT IN (
                SELECT id FROM public.movie_play_history
                ORDER BY played_at DESC, id DESC
                LIMIT ?
            )
            """;

    private final JdbcTemplate jdbcTemplate;
    private final TransactionTemplate transactionTemplate;
    private final Clock clock;

    public MoviePlayHistoryService(
            JdbcTemplate jdbcTemplate, TransactionTemplate transactionTemplate, Clock clock) {
        this.jdbcTemplate = jdbcTemplate;
        this.transactionTemplate = transactionTemplate;
        this.clock = clock;
    }

    @PostConstruct
    public void initialize() {
        try {
            jdbcTemplate.execute(CREATE_TABLE_SQL);
            jdbcTemplate.execute(CREATE_INDEX_SQL);
        } catch (Exception ex) {
            LOG.warn("Failed to initialize public.movie_play_history table: {}", ex.getMessage());
        }
    }

    public List<MoviePlayHistoryItem> listHistory() {
        return List.copyOf(jdbcTemplate.query(LIST_HISTORY_SQL, this::mapRow, MAX_HISTORY));
    }

    public int recordPlay(List<String> rawUids, String rawSource) {
        if (rawUids == null || rawUids.isEmpty()) {
            return 0;
        }
        List<String> uniqueUids = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        for (String raw : rawUids) {
            if (raw == null) {
                continue;
            }
            String trimmed = raw.trim();
            if (!trimmed.isEmpty() && trimmed.length() <= 128 && seen.add(trimmed)) {
                uniqueUids.add(trimmed);
            }
        }
        if (uniqueUids.isEmpty()) {
            return 0;
        }

        String source = normalizeSource(rawSource);
        Timestamp now = Timestamp.from(clock.instant());
        transactionTemplate.executeWithoutResult(
                status -> {
                    for (String uid : uniqueUids) {
                        jdbcTemplate.update(INSERT_SQL, uid, source, now);
                    }
                    jdbcTemplate.update(TRIM_SQL, MAX_HISTORY);
                });
        return uniqueUids.size();
    }

    public void deleteEntry(Long historyId) {
        if (historyId == null || historyId < 1) {
            return;
        }
        jdbcTemplate.update("DELETE FROM public.movie_play_history WHERE id = ?", historyId);
    }

    public int clearHistory() {
        return jdbcTemplate.update("DELETE FROM public.movie_play_history");
    }

    static String normalizeSource(String rawSource) {
        if (rawSource == null || rawSource.isBlank()) {
            return "vlc";
        }
        String normalized = rawSource.trim().toLowerCase(Locale.ROOT);
        return ALLOWED_SOURCES.contains(normalized) ? normalized : "vlc";
    }

    private MoviePlayHistoryItem mapRow(ResultSet rs, int rowNum) throws SQLException {
        int rawDuration = rs.getInt("duration");
        Integer duration = rs.wasNull() ? null : rawDuration;
        Timestamp ts = rs.getTimestamp("played_at");
        Instant playedAt = ts != null ? ts.toInstant() : null;
        return new MoviePlayHistoryItem(
                rs.getLong("history_id"),
                rs.getLong("movie_id"),
                rs.getString("uid"),
                rs.getString("title"),
                rs.getString("path"),
                duration,
                rs.getInt("access_count"),
                rs.getInt("favorite_level"),
                normalizeSource(rs.getString("source")),
                playedAt);
    }
}
