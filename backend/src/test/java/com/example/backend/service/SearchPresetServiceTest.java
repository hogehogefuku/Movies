package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.backend.dto.SearchPresetItem;
import com.example.backend.exception.InvalidRangeException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.json.JsonMapper;

@ActiveProfiles("test")
class SearchPresetServiceTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @TempDir Path tempDir;

    @Test
    void loadsDefaultPresetsWhenFileMissingThenPersistsAndReloadsUpdates() throws Exception {
        Path storage = tempDir.resolve("data").resolve("search-presets.json");
        SearchPresetService service = new SearchPresetService(storage, jsonMapper);

        List<SearchPresetItem> defaults = service.getPresets();
        assertThat(defaults).isNotEmpty();
        assertThat(defaults.get(0).label()).isEqualTo("天野こころ");

        List<SearchPresetItem> saved =
                service.savePresets(
                        List.of(
                                new SearchPresetItem("  テストA  ", "  キーワードA||別名A  "),
                                new SearchPresetItem("テストB", "キーワードB")));
        assertThat(saved)
                .containsExactly(
                        new SearchPresetItem("テストA", "キーワードA||別名A"),
                        new SearchPresetItem("テストB", "キーワードB"));
        assertThat(Files.isRegularFile(storage)).isTrue();

        List<SearchPresetItem> reloaded = service.getPresets();
        assertThat(reloaded).isEqualTo(saved);
    }

    @Test
    void rejectsInvalidItemsAndFallsBackWhenStoredJsonCorrupted() throws Exception {
        Path storage = tempDir.resolve("search-presets.json");
        SearchPresetService service = new SearchPresetService(storage, jsonMapper);

        assertThatThrownBy(() -> service.savePresets(null))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(() -> service.savePresets(List.of(new SearchPresetItem("   ", "val"))))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(() -> service.savePresets(List.of(new SearchPresetItem("lbl", "   "))))
                .isInstanceOf(InvalidRangeException.class);

        Files.writeString(storage, "{invalid-json", StandardCharsets.UTF_8);
        assertThat(service.getPresets()).isNotEmpty();
    }
}
