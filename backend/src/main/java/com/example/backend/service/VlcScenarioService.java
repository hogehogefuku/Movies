package com.example.backend.service;

import com.example.backend.dto.VlcScenarioItem;
import com.example.backend.dto.VlcScenarioSlot;
import com.example.backend.exception.InvalidRangeException;
import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

@Service
public class VlcScenarioService {

    public static final int MAX_SLOTS = 6;

    private static final Logger LOG = LoggerFactory.getLogger(VlcScenarioService.class);
    private static final String CREATE_TABLE_SQL =
            """
            CREATE TABLE IF NOT EXISTS public.vlc_scenario (
                id          VARCHAR(64)  PRIMARY KEY,
                name        VARCHAR(120) NOT NULL,
                description VARCHAR(500) NOT NULL DEFAULT '',
                tags_json   TEXT         NOT NULL DEFAULT '[]',
                pinned      BOOLEAN      NOT NULL DEFAULT FALSE,
                slots_json  TEXT         NOT NULL DEFAULT '[]',
                sort_order  INTEGER      NOT NULL DEFAULT 0,
                created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
                updated_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
            )
            """;
    private static final String SELECT_ALL_SQL =
            """
            SELECT id, name, description, tags_json, pinned, slots_json
            FROM public.vlc_scenario
            ORDER BY sort_order ASC, id ASC
            """;
    private static final String UPSERT_SQL =
            """
            INSERT INTO public.vlc_scenario (
                id, name, description, tags_json, pinned, slots_json, sort_order,
                created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT (id)
            DO UPDATE SET
                name        = EXCLUDED.name,
                description = EXCLUDED.description,
                tags_json   = EXCLUDED.tags_json,
                pinned      = EXCLUDED.pinned,
                slots_json  = EXCLUDED.slots_json,
                sort_order  = EXCLUDED.sort_order,
                updated_at  = EXCLUDED.updated_at
            """;

    private final JdbcTemplate jdbcTemplate;
    private final TransactionTemplate transactionTemplate;
    private final JsonMapper jsonMapper;
    private final Clock clock;
    private final Path legacyJsonPath;

    @Autowired
    public VlcScenarioService(
            JdbcTemplate jdbcTemplate,
            TransactionTemplate transactionTemplate,
            JsonMapper jsonMapper,
            Clock clock,
            @Value("${app.media.vlc-scenarios-path:data/vlc-scenarios.json}")
                    String legacyPathRaw) {
        this(
                jdbcTemplate,
                transactionTemplate,
                jsonMapper,
                clock,
                legacyPathRaw == null || legacyPathRaw.isBlank()
                        ? null
                        : Path.of(legacyPathRaw.trim()).toAbsolutePath().normalize());
    }

    VlcScenarioService(
            JdbcTemplate jdbcTemplate,
            TransactionTemplate transactionTemplate,
            JsonMapper jsonMapper,
            Clock clock,
            Path legacyJsonPath) {
        this.jdbcTemplate = jdbcTemplate;
        this.transactionTemplate = transactionTemplate;
        this.jsonMapper = jsonMapper;
        this.clock = clock;
        this.legacyJsonPath =
                legacyJsonPath == null ? null : legacyJsonPath.toAbsolutePath().normalize();
    }

    @PostConstruct
    public void initialize() {
        try {
            jdbcTemplate.execute(CREATE_TABLE_SQL);
            migrateLegacyJsonIfNeeded();
        } catch (Exception ex) {
            LOG.warn("Failed to initialize public.vlc_scenario table: {}", ex.getMessage());
        }
    }

    public List<VlcScenarioItem> getScenarios() {
        List<VlcScenarioItem> rows = jdbcTemplate.query(SELECT_ALL_SQL, this::mapRow);
        return List.copyOf(rows);
    }

    public List<VlcScenarioItem> saveScenarios(List<VlcScenarioItem> items) {
        if (items == null) {
            throw new InvalidRangeException("シナリオ一覧を指定してください。");
        }
        List<VlcScenarioItem> normalized = new ArrayList<>(items.size());
        Set<String> usedIds = new HashSet<>();
        for (VlcScenarioItem item : items) {
            normalized.add(validateAndNormalizeItem(item, usedIds));
        }

        persistAll(normalized);
        return List.copyOf(normalized);
    }

    void migrateLegacyJsonIfNeeded() {
        if (legacyJsonPath == null || !Files.isRegularFile(legacyJsonPath)) {
            return;
        }
        Integer count =
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM public.vlc_scenario", Integer.class);
        if (count != null && count > 0) {
            return;
        }
        List<VlcScenarioItem> legacyItems = readFromLegacyPath(legacyJsonPath);
        if (legacyItems.isEmpty()) {
            return;
        }
        persistAll(legacyItems);
        LOG.info(
                "Migrated {} VLC scenario(s) from {} to PostgreSQL public.vlc_scenario.",
                legacyItems.size(),
                legacyJsonPath);
        Path backupPath = legacyJsonPath.resolveSibling(legacyJsonPath.getFileName() + ".migrated");
        try {
            Files.move(legacyJsonPath, backupPath, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException ex) {
            LOG.warn("Could not rename migrated JSON {}: {}", legacyJsonPath, ex.getMessage());
        }
    }

    private void persistAll(List<VlcScenarioItem> normalized) {
        Timestamp now = Timestamp.from(clock.instant());
        transactionTemplate.executeWithoutResult(
                status -> {
                    if (normalized.isEmpty()) {
                        jdbcTemplate.update("DELETE FROM public.vlc_scenario");
                        return;
                    }
                    Set<String> keptIds = new HashSet<>(normalized.size());
                    for (int i = 0; i < normalized.size(); i++) {
                        VlcScenarioItem item = normalized.get(i);
                        keptIds.add(item.id());
                        String tagsJson = jsonMapper.writeValueAsString(item.tags());
                        String slotsJson = jsonMapper.writeValueAsString(item.slots());
                        jdbcTemplate.update(
                                UPSERT_SQL,
                                item.id(),
                                item.name(),
                                item.description(),
                                tagsJson,
                                Boolean.TRUE.equals(item.pinned()),
                                slotsJson,
                                i,
                                now,
                                now);
                    }
                    List<String> existingIds =
                            jdbcTemplate.query(
                                    "SELECT id FROM public.vlc_scenario",
                                    (rs, rowNum) -> rs.getString(1));
                    for (String existingId : existingIds) {
                        if (!keptIds.contains(existingId)) {
                            jdbcTemplate.update(
                                    "DELETE FROM public.vlc_scenario WHERE id = ?", existingId);
                        }
                    }
                });
    }

    private VlcScenarioItem mapRow(ResultSet rs, int rowNum) throws SQLException {
        String id = rs.getString("id");
        String name = rs.getString("name");
        String description = rs.getString("description");
        List<String> tags = normalizeTags(parseTagsJson(rs.getString("tags_json")));
        boolean pinned = rs.getBoolean("pinned");
        List<VlcScenarioSlot> slots = parseSlotsJson(rs.getString("slots_json"));
        return new VlcScenarioItem(
                id, name, description == null ? "" : description, tags, pinned, slots);
    }

    private List<String> parseTagsJson(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            List<String> parsed = jsonMapper.readValue(json, new TypeReference<List<String>>() {});
            return parsed == null ? List.of() : parsed;
        } catch (Exception ex) {
            LOG.warn("Failed to parse scenario tags_json: {}", ex.getMessage());
            return List.of();
        }
    }

    private List<VlcScenarioSlot> parseSlotsJson(String json) {
        if (json == null || json.isBlank()) {
            return List.of();
        }
        try {
            List<VlcScenarioSlot> parsed =
                    jsonMapper.readValue(json, new TypeReference<List<VlcScenarioSlot>>() {});
            return parsed == null ? List.of() : List.copyOf(parsed);
        } catch (Exception ex) {
            LOG.warn("Failed to parse scenario slots_json: {}", ex.getMessage());
            return List.of();
        }
    }

    private VlcScenarioItem validateAndNormalizeItem(VlcScenarioItem item, Set<String> usedIds) {
        if (item == null || item.name() == null || item.name().trim().isEmpty()) {
            throw new InvalidRangeException("シナリオ名は必須です。");
        }
        String name = item.name().trim();
        String description = item.description() == null ? "" : item.description().trim();
        List<String> normalizedTags = normalizeTags(item.tags());
        boolean pinned = Boolean.TRUE.equals(item.pinned());

        String rawId = item.id() == null ? "" : item.id().trim();
        String id = rawId.isEmpty() || !usedIds.add(rawId) ? generateUniqueId(usedIds) : rawId;

        List<VlcScenarioSlot> rawSlots = item.slots();
        if (rawSlots == null || rawSlots.isEmpty()) {
            throw new InvalidRangeException("シナリオ「" + name + "」には 1 件以上の動画スロットが必要です。");
        }
        if (rawSlots.size() > MAX_SLOTS) {
            throw new InvalidRangeException("動画スロットは最大 " + MAX_SLOTS + " 件までです。");
        }

        List<VlcScenarioSlot> normalizedSlots = new ArrayList<>(rawSlots.size());
        for (VlcScenarioSlot slot : rawSlots) {
            if (slot == null || slot.movieId() == null || slot.movieId() < 1) {
                throw new InvalidRangeException("動画 ID が不正です。");
            }
            if (slot.uid() == null || slot.uid().trim().isEmpty()) {
                throw new InvalidRangeException("動画 UID は必須です。");
            }
            if (slot.startTimeSeconds() < 0) {
                throw new InvalidRangeException("開始秒数は 0 以上で指定してください。");
            }
            normalizedSlots.add(
                    new VlcScenarioSlot(
                            slot.movieId(), slot.uid().trim(), slot.startTimeSeconds()));
        }

        return new VlcScenarioItem(
                id, name, description, normalizedTags, pinned, List.copyOf(normalizedSlots));
    }

    private List<String> normalizeTags(List<String> rawTags) {
        if (rawTags == null || rawTags.isEmpty()) {
            return List.of();
        }
        List<String> result = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (String raw : rawTags) {
            if (raw == null) {
                continue;
            }
            String trimmed = raw.trim();
            if (trimmed.isEmpty() || trimmed.length() > 30) {
                continue;
            }
            if (seen.add(trimmed)) {
                result.add(trimmed);
                if (result.size() >= 10) {
                    break;
                }
            }
        }
        return List.copyOf(result);
    }

    private String generateUniqueId(Set<String> usedIds) {
        String candidate;
        do {
            candidate = "sc-" + UUID.randomUUID().toString().substring(0, 8);
        } while (!usedIds.add(candidate));
        return candidate;
    }

    private List<VlcScenarioItem> readFromLegacyPath(Path path) {
        try {
            String json = Files.readString(path, StandardCharsets.UTF_8);
            List<VlcScenarioItem> parsed =
                    jsonMapper.readValue(json, new TypeReference<List<VlcScenarioItem>>() {});
            return sanitize(parsed);
        } catch (Exception ex) {
            LOG.warn("Failed to read legacy VLC scenarios from {}: {}", path, ex.getMessage());
            return List.of();
        }
    }

    private List<VlcScenarioItem> sanitize(List<VlcScenarioItem> raw) {
        if (raw == null || raw.isEmpty()) {
            return List.of();
        }
        List<VlcScenarioItem> result = new ArrayList<>(raw.size());
        Set<String> usedIds = new HashSet<>();
        for (VlcScenarioItem item : raw) {
            try {
                result.add(validateAndNormalizeItem(item, usedIds));
            } catch (InvalidRangeException ignored) {
                // Skip malformed entry when migrating legacy JSON
            }
        }
        return List.copyOf(result);
    }
}
