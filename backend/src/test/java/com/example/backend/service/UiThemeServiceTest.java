package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.backend.dto.UiThemeResponse;
import com.example.backend.exception.InvalidRangeException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.json.JsonMapper;

@ActiveProfiles("test")
class UiThemeServiceTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @TempDir Path tempDir;

    @Test
    void defaultsThenPersistsThemeAndAnimation() {
        Path storage = tempDir.resolve("data").resolve("ui-theme.json");
        UiThemeService service = new UiThemeService(storage, jsonMapper);

        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("classic", "subtle"));

        UiThemeResponse saved = service.saveTheme("  CINEMA  ", "  RICH ");
        assertThat(saved).isEqualTo(new UiThemeResponse("cinema", "rich"));
        assertThat(Files.isRegularFile(storage)).isTrue();
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("cinema", "rich"));

        // Omitting animation preserves previously saved animation mode
        assertThat(service.saveTheme("retro90s", null))
                .isEqualTo(new UiThemeResponse("retro90s", "rich"));
        assertThat(service.saveTheme("classic", "off"))
                .isEqualTo(new UiThemeResponse("classic", "off"));
    }

    @Test
    void rejectsInvalidValuesAndFallsBackOnCorruptOrLegacyFile() throws Exception {
        Path storage = tempDir.resolve("ui-theme.json");
        UiThemeService service = new UiThemeService(storage, jsonMapper);

        assertThatThrownBy(() -> service.saveTheme(null, "subtle"))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(() -> service.saveTheme("   ", "subtle"))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(() -> service.saveTheme("unknown-theme", "subtle"))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(() -> service.saveTheme("classic", "turbo"))
                .isInstanceOf(InvalidRangeException.class);

        Files.writeString(storage, "{not-valid-json", StandardCharsets.UTF_8);
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("classic", "subtle"));

        Files.writeString(
                storage,
                "{\"theme\":\"deleted-theme\",\"animation\":\"bad\"}",
                StandardCharsets.UTF_8);
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("classic", "subtle"));

        Files.writeString(storage, "{\"theme\":\"cyber\"}", StandardCharsets.UTF_8);
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("cyber", "subtle"));

        Files.writeString(storage, "null", StandardCharsets.UTF_8);
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("classic", "subtle"));
    }
}
