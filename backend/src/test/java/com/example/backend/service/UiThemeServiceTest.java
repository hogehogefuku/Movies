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
    void defaultsToClassicThenPersistsAndReloadsTheme() {
        Path storage = tempDir.resolve("data").resolve("ui-theme.json");
        UiThemeService service = new UiThemeService(storage, jsonMapper);

        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("classic"));

        UiThemeResponse saved = service.saveTheme("  CINEMA  ");
        assertThat(saved).isEqualTo(new UiThemeResponse("cinema"));
        assertThat(Files.isRegularFile(storage)).isTrue();
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("cinema"));

        assertThat(service.saveTheme("retro90s")).isEqualTo(new UiThemeResponse("retro90s"));
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("retro90s"));
    }

    @Test
    void rejectsInvalidThemesAndFallsBackOnCorruptOrUnknownFile() throws Exception {
        Path storage = tempDir.resolve("ui-theme.json");
        UiThemeService service = new UiThemeService(storage, jsonMapper);

        assertThatThrownBy(() -> service.saveTheme(null)).isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(() -> service.saveTheme("   "))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(() -> service.saveTheme("unknown-theme"))
                .isInstanceOf(InvalidRangeException.class);

        Files.writeString(storage, "{not-valid-json", StandardCharsets.UTF_8);
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("classic"));

        Files.writeString(storage, "{\"theme\":\"deleted-theme\"}", StandardCharsets.UTF_8);
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("classic"));

        Files.writeString(storage, "{\"theme\":null}", StandardCharsets.UTF_8);
        assertThat(service.getTheme()).isEqualTo(new UiThemeResponse("classic"));
    }
}
