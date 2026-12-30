package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.backend.dto.VlcScenarioItem;
import com.example.backend.dto.VlcScenarioSlot;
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
class VlcScenarioServiceTest {

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @TempDir Path tempDir;

    @Test
    void returnsEmptyByDefaultThenPersistsAndReloadsScenarios() {
        Path storage = tempDir.resolve("data").resolve("vlc-scenarios.json");
        VlcScenarioService service = new VlcScenarioService(storage, jsonMapper);

        assertThat(service.getScenarios()).isEmpty();

        List<VlcScenarioItem> saved =
                service.saveScenarios(
                        List.of(
                                new VlcScenarioItem(
                                        "",
                                        "  名シーン集  ",
                                        "  お気に入り6枠  ",
                                        List.of(
                                                new VlcScenarioSlot(10L, " uid-10 ", 125),
                                                new VlcScenarioSlot(10L, "uid-10", 640))),
                                new VlcScenarioItem(
                                        "custom-id",
                                        "シナリオ2",
                                        null,
                                        List.of(new VlcScenarioSlot(20L, "uid-20", 0)))));

        assertThat(saved).hasSize(2);
        assertThat(saved.get(0).id()).startsWith("sc-");
        assertThat(saved.get(0).name()).isEqualTo("名シーン集");
        assertThat(saved.get(0).description()).isEqualTo("お気に入り6枠");
        assertThat(saved.get(0).slots().get(0).uid()).isEqualTo("uid-10");
        assertThat(saved.get(1).id()).isEqualTo("custom-id");
        assertThat(saved.get(1).description()).isEmpty();
        assertThat(Files.isRegularFile(storage)).isTrue();

        assertThat(service.getScenarios()).isEqualTo(saved);
    }

    @Test
    void rejectsInvalidInputsAndHandlesCorruptFileGracefully() throws Exception {
        Path storage = tempDir.resolve("vlc-scenarios.json");
        VlcScenarioService service = new VlcScenarioService(storage, jsonMapper);

        assertThatThrownBy(() -> service.saveScenarios(null))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.saveScenarios(
                                        List.of(
                                                new VlcScenarioItem(
                                                        "id1",
                                                        "   ",
                                                        "",
                                                        List.of(
                                                                new VlcScenarioSlot(
                                                                        1L, "u1", 0))))))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.saveScenarios(
                                        List.of(
                                                new VlcScenarioItem(
                                                        "id1", "empty", "", List.of()))))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.saveScenarios(
                                        List.of(
                                                new VlcScenarioItem(
                                                        "id1",
                                                        "too-many",
                                                        "",
                                                        List.of(
                                                                new VlcScenarioSlot(1L, "u", 0),
                                                                new VlcScenarioSlot(2L, "u", 0),
                                                                new VlcScenarioSlot(3L, "u", 0),
                                                                new VlcScenarioSlot(4L, "u", 0),
                                                                new VlcScenarioSlot(5L, "u", 0),
                                                                new VlcScenarioSlot(6L, "u", 0),
                                                                new VlcScenarioSlot(7L, "u", 0))))))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.saveScenarios(
                                        List.of(
                                                new VlcScenarioItem(
                                                        "id1",
                                                        "bad-slot",
                                                        "",
                                                        List.of(new VlcScenarioSlot(0L, "u", 0))))))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.saveScenarios(
                                        List.of(
                                                new VlcScenarioItem(
                                                        "id1",
                                                        "bad-uid",
                                                        "",
                                                        List.of(
                                                                new VlcScenarioSlot(
                                                                        1L, "  ", 0))))))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.saveScenarios(
                                        List.of(
                                                new VlcScenarioItem(
                                                        "id1",
                                                        "neg-time",
                                                        "",
                                                        List.of(
                                                                new VlcScenarioSlot(
                                                                        1L, "u", -5))))))
                .isInstanceOf(InvalidRangeException.class);

        Files.writeString(storage, "{corrupt-json", StandardCharsets.UTF_8);
        assertThat(service.getScenarios()).isEmpty();

        Files.writeString(
                storage,
                "[{\"id\":\"ok\",\"name\":\"valid\",\"slots\":[{\"movieId\":1,\"uid\":\"u1\",\"startTimeSeconds\":10}]},"
                    + "{\"id\":\"bad\",\"name\":\"\",\"slots\":[]}]",
                StandardCharsets.UTF_8);
        List<VlcScenarioItem> sanitized = service.getScenarios();
        assertThat(sanitized).hasSize(1);
        assertThat(sanitized.get(0).id()).isEqualTo("ok");
    }
}
