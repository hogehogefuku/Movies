package com.example.backend.service;

import com.example.backend.dto.UiThemeResponse;
import com.example.backend.exception.InvalidRangeException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.locks.ReadWriteLock;
import java.util.concurrent.locks.ReentrantReadWriteLock;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import tools.jackson.databind.json.JsonMapper;

@Service
public class UiThemeService {

    public static final String DEFAULT_THEME = "classic";
    public static final String DEFAULT_ANIMATION = "subtle";
    public static final Set<String> ALLOWED_THEMES =
            Set.of("classic", "cinema", "cyber", "midnight", "cafe", "retro90s");
    public static final Set<String> ALLOWED_ANIMATIONS = Set.of("off", "subtle", "rich");

    private static final Logger LOG = LoggerFactory.getLogger(UiThemeService.class);

    private final Path storagePath;
    private final JsonMapper jsonMapper;
    private final ReadWriteLock lock = new ReentrantReadWriteLock();

    @Autowired
    public UiThemeService(
            @Value("${app.media.ui-theme-path:data/ui-theme.json}") String storagePathRaw,
            JsonMapper jsonMapper) {
        this(Path.of(storagePathRaw.trim()).toAbsolutePath().normalize(), jsonMapper);
    }

    UiThemeService(Path storagePath, JsonMapper jsonMapper) {
        this.storagePath = storagePath.toAbsolutePath().normalize();
        this.jsonMapper = jsonMapper;
    }

    public UiThemeResponse getTheme() {
        lock.readLock().lock();
        try {
            if (Files.isRegularFile(storagePath)) {
                return readFromPath(storagePath);
            }
        } finally {
            lock.readLock().unlock();
        }
        return new UiThemeResponse(DEFAULT_THEME, DEFAULT_ANIMATION);
    }

    public UiThemeResponse saveTheme(String rawTheme, String rawAnimation) {
        String normalizedTheme = normalizeAndValidateTheme(rawTheme);

        lock.writeLock().lock();
        try {
            String currentAnimation =
                    Files.isRegularFile(storagePath)
                            ? readFromPath(storagePath).animation()
                            : DEFAULT_ANIMATION;
            String normalizedAnimation =
                    rawAnimation == null
                            ? currentAnimation
                            : normalizeAndValidateAnimation(rawAnimation);
            UiThemeResponse response = new UiThemeResponse(normalizedTheme, normalizedAnimation);
            writeAtomically(response);
            return response;
        } catch (IOException ex) {
            LOG.error("Failed to save UI theme to {}: {}", storagePath, ex.getMessage());
            throw new IllegalStateException("テーマ設定ファイルの保存に失敗しました: " + ex.getMessage(), ex);
        } finally {
            lock.writeLock().unlock();
        }
    }

    private String normalizeAndValidateTheme(String rawTheme) {
        if (rawTheme == null) {
            throw new InvalidRangeException("テーマ ID は必須です。");
        }
        String normalized = rawTheme.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_THEMES.contains(normalized)) {
            throw new InvalidRangeException("未対応のテーマ ID です: " + rawTheme);
        }
        return normalized;
    }

    private String normalizeAndValidateAnimation(String rawAnimation) {
        String normalized = rawAnimation.trim().toLowerCase(Locale.ROOT);
        if (!ALLOWED_ANIMATIONS.contains(normalized)) {
            throw new InvalidRangeException("未対応のアニメーション設定です: " + rawAnimation);
        }
        return normalized;
    }

    private UiThemeResponse readFromPath(Path path) {
        try {
            String json = Files.readString(path, StandardCharsets.UTF_8);
            UiThemeResponse parsed = jsonMapper.readValue(json, UiThemeResponse.class);
            if (parsed == null) {
                return new UiThemeResponse(DEFAULT_THEME, DEFAULT_ANIMATION);
            }
            String theme = sanitizeValue(parsed.theme(), ALLOWED_THEMES, DEFAULT_THEME);
            String animation =
                    sanitizeValue(parsed.animation(), ALLOWED_ANIMATIONS, DEFAULT_ANIMATION);
            return new UiThemeResponse(theme, animation);
        } catch (Exception ex) {
            LOG.warn("Failed to read UI theme from {}: {}", path, ex.getMessage());
            return new UiThemeResponse(DEFAULT_THEME, DEFAULT_ANIMATION);
        }
    }

    private String sanitizeValue(String raw, Set<String> allowed, String fallback) {
        if (raw == null) {
            return fallback;
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        return allowed.contains(normalized) ? normalized : fallback;
    }

    private void writeAtomically(UiThemeResponse response) throws IOException {
        Path parent = storagePath.getParent();
        if (parent != null) {
            Files.createDirectories(parent);
        }
        String json = jsonMapper.writerWithDefaultPrettyPrinter().writeValueAsString(response);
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
