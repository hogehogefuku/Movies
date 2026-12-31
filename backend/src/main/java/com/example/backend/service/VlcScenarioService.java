package com.example.backend.service;

import com.example.backend.dto.VlcScenarioItem;
import com.example.backend.dto.VlcScenarioSlot;
import com.example.backend.exception.InvalidRangeException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.locks.ReadWriteLock;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

@Service
public class VlcScenarioService {

    public static final int MAX_SLOTS = 6;

    private static final Logger LOG = LoggerFactory.getLogger(VlcScenarioService.class);

    private final Path storagePath;
    private final JsonMapper jsonMapper;
    private final ReadWriteLock lock = new ReentrantReadWriteLock();

    @Autowired
    public VlcScenarioService(
            @Value("${app.media.vlc-scenarios-path:data/vlc-scenarios.json}") String storagePathRaw,
            JsonMapper jsonMapper) {
        this(Path.of(storagePathRaw.trim()).toAbsolutePath().normalize(), jsonMapper);
    }

    VlcScenarioService(Path storagePath, JsonMapper jsonMapper) {
        this.storagePath = storagePath.toAbsolutePath().normalize();
        this.jsonMapper = jsonMapper;
    }

    public List<VlcScenarioItem> getScenarios() {
        lock.readLock().lock();
        try {
            if (Files.isRegularFile(storagePath)) {
                return readFromPath(storagePath);
            }
        } finally {
            lock.readLock().unlock();
        }
        return List.of();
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

        lock.writeLock().lock();
        try {
            writeAtomically(normalized);
            return List.copyOf(normalized);
        } catch (IOException ex) {
            LOG.error("Failed to save VLC scenarios to {}: {}", storagePath, ex.getMessage());
            throw new IllegalStateException("シナリオ設定ファイルの保存に失敗しました: " + ex.getMessage(), ex);
        } finally {
            lock.writeLock().unlock();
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

    private List<VlcScenarioItem> readFromPath(Path path) {
        try {
            String json = Files.readString(path, StandardCharsets.UTF_8);
            List<VlcScenarioItem> parsed =
                    jsonMapper.readValue(json, new TypeReference<List<VlcScenarioItem>>() {});
            return sanitize(parsed);
        } catch (Exception ex) {
            LOG.warn("Failed to read VLC scenarios from {}: {}", path, ex.getMessage());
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
                // Skip malformed entry when reading persisted file
            }
        }
        return List.copyOf(result);
    }

    private void writeAtomically(List<VlcScenarioItem> items) throws IOException {
        Path parent = storagePath.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        String json = jsonMapper.writerWithDefaultPrettyPrinter().writeValueAsString(items);
        Path tmp = storagePath.resolveSibling(storagePath.getFileName() + ".tmp");
        Files.writeString(tmp, json + System.lineSeparator(), StandardCharsets.UTF_8);
        try {
            Files.move(
                    tmp,
                    storagePath,
                    StandardCopyOption.REPLACE_EXISTING,
                    StandardCopyOption.ATOMIC_MOVE);
        } catch (IOException atomicUnsupported) {
            Files.move(tmp, storagePath, StandardCopyOption.REPLACE_EXISTING);
        }
    }
}
