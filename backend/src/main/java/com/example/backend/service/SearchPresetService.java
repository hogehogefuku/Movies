package com.example.backend.service;

import com.example.backend.dto.SearchPresetItem;
import com.example.backend.exception.InvalidRangeException;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.locks.ReadWriteLock;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

@Service
public class SearchPresetService {

    private static final Logger LOG = LoggerFactory.getLogger(SearchPresetService.class);
    private static final String DEFAULT_RESOURCE = "default-search-presets.json";

    private final Path storagePath;
    private final JsonMapper jsonMapper;
    private final ReadWriteLock lock = new ReentrantReadWriteLock();

    @Autowired
    public SearchPresetService(
            @Value("${app.media.search-presets-path:data/search-presets.json}")
                    String storagePathRaw,
            JsonMapper jsonMapper) {
        this(Path.of(storagePathRaw.trim()).toAbsolutePath().normalize(), jsonMapper);
    }

    SearchPresetService(Path storagePath, JsonMapper jsonMapper) {
        this.storagePath = storagePath.toAbsolutePath().normalize();
        this.jsonMapper = jsonMapper;
    }

    public List<SearchPresetItem> getPresets() {
        lock.readLock().lock();
        try {
            if (Files.isRegularFile(storagePath)) {
                return readFromPath(storagePath);
            }
        } finally {
            lock.readLock().unlock();
        }
        return loadDefaultPresets();
    }

    public List<SearchPresetItem> savePresets(List<SearchPresetItem> items) {
        if (items == null) {
            throw new InvalidRangeException("検索 TIPS リストを指定してください。");
        }
        List<SearchPresetItem> normalized = new ArrayList<>(items.size());
        for (SearchPresetItem item : items) {
            if (item == null || item.label() == null || item.value() == null) {
                throw new InvalidRangeException("表示名と検索キーワードは必須です。");
            }
            String label = item.label().trim();
            String value = item.value().trim();
            if (label.isEmpty() || value.isEmpty()) {
                throw new InvalidRangeException("表示名と検索キーワードは空にできません。");
            }
            normalized.add(new SearchPresetItem(label, value));
        }

        lock.writeLock().lock();
        try {
            writeAtomically(normalized);
            return List.copyOf(normalized);
        } catch (IOException ex) {
            LOG.error("Failed to save search presets to {}: {}", storagePath, ex.getMessage());
            throw new IllegalStateException("検索 TIPS ファイルの保存に失敗しました: " + ex.getMessage(), ex);
        } finally {
            lock.writeLock().unlock();
        }
    }

    private List<SearchPresetItem> readFromPath(Path path) {
        try {
            String json = Files.readString(path, StandardCharsets.UTF_8);
            List<SearchPresetItem> parsed =
                    jsonMapper.readValue(json, new TypeReference<List<SearchPresetItem>>() {});
            return sanitize(parsed);
        } catch (Exception ex) {
            LOG.warn("Failed to read search presets from {}: {}", path, ex.getMessage());
            return loadDefaultPresets();
        }
    }

    private List<SearchPresetItem> loadDefaultPresets() {
        ClassPathResource resource = new ClassPathResource(DEFAULT_RESOURCE);
        if (!resource.exists()) {
            return List.of();
        }
        try (InputStream in = resource.getInputStream()) {
            List<SearchPresetItem> parsed =
                    jsonMapper.readValue(in, new TypeReference<List<SearchPresetItem>>() {});
            return sanitize(parsed);
        } catch (Exception ex) {
            LOG.warn("Failed to read default search presets: {}", ex.getMessage());
            return List.of();
        }
    }

    private List<SearchPresetItem> sanitize(List<SearchPresetItem> raw) {
        if (raw == null || raw.isEmpty()) {
            return List.of();
        }
        List<SearchPresetItem> result = new ArrayList<>(raw.size());
        for (SearchPresetItem item : raw) {
            if (item == null || item.label() == null || item.value() == null) {
                continue;
            }
            String label = item.label().trim();
            String value = item.value().trim();
            if (!label.isEmpty() && !value.isEmpty()) {
                result.add(new SearchPresetItem(label, value));
            }
        }
        return List.copyOf(result);
    }

    private void writeAtomically(List<SearchPresetItem> items) throws IOException {
        Path parent = storagePath.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        String prettyJson = jsonMapper.writerWithDefaultPrettyPrinter().writeValueAsString(items);
        Path tmpFile = storagePath.resolveSibling(storagePath.getFileName().toString() + ".tmp");
        try {
            Files.writeString(tmpFile, prettyJson + "\n", StandardCharsets.UTF_8);
            Files.move(tmpFile, storagePath, StandardCopyOption.REPLACE_EXISTING);
        } finally {
            Files.deleteIfExists(tmpFile);
        }
    }
}
