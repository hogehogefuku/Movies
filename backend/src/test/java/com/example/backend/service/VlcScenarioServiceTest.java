package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.backend.dto.VlcScenarioItem;
import com.example.backend.dto.VlcScenarioSlot;
import com.example.backend.exception.InvalidRangeException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

@ActiveProfiles("test")
@ExtendWith(MockitoExtension.class)
class VlcScenarioServiceTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-31T12:00:00Z"), ZoneOffset.UTC);

    private final JsonMapper jsonMapper = JsonMapper.builder().build();

    @Mock private JdbcTemplate jdbcTemplate;
    @Mock private TransactionTemplate transactionTemplate;
    @Mock private TransactionStatus transactionStatus;

    @TempDir Path tempDir;

    @BeforeEach
    void setUp() {
        lenient()
                .doAnswer(
                        inv -> {
                            @SuppressWarnings("unchecked")
                            Consumer<TransactionStatus> action = inv.getArgument(0);
                            action.accept(transactionStatus);
                            return null;
                        })
                .when(transactionTemplate)
                .executeWithoutResult(any());
    }

    @Test
    void normalizesTagsPinnedAndSavesToDatabaseAndDeletesRemovedIds() {
        when(jdbcTemplate.query(eq("SELECT id FROM public.vlc_scenario"), any(RowMapper.class)))
                .thenReturn(List.of("custom-id", "removed-id"));

        VlcScenarioService service =
                new VlcScenarioService(
                        jdbcTemplate, transactionTemplate, jsonMapper, FIXED_CLOCK, (Path) null);

        List<VlcScenarioItem> saved =
                service.saveScenarios(
                        List.of(
                                new VlcScenarioItem(
                                        "",
                                        "  名シーン集  ",
                                        "  お気に入り6枠  ",
                                        List.of(" 推し ", "推し", "", "見比べ"),
                                        true,
                                        List.of(
                                                new VlcScenarioSlot(10L, " uid-10 ", 125),
                                                new VlcScenarioSlot(10L, "uid-10", 640))),
                                new VlcScenarioItem(
                                        "custom-id",
                                        "シナリオ2",
                                        null,
                                        null,
                                        false,
                                        List.of(new VlcScenarioSlot(20L, "uid-20", 0)))));

        assertThat(saved).hasSize(2);
        assertThat(saved.get(0).id()).startsWith("sc-");
        assertThat(saved.get(0).name()).isEqualTo("名シーン集");
        assertThat(saved.get(0).description()).isEqualTo("お気に入り6枠");
        assertThat(saved.get(0).tags()).containsExactly("推し", "見比べ");
        assertThat(saved.get(0).pinned()).isTrue();
        assertThat(saved.get(0).slots().get(0).uid()).isEqualTo("uid-10");
        assertThat(saved.get(1).id()).isEqualTo("custom-id");
        assertThat(saved.get(1).description()).isEmpty();
        assertThat(saved.get(1).tags()).isEmpty();
        assertThat(saved.get(1).pinned()).isFalse();

        verify(jdbcTemplate)
                .update(eq("DELETE FROM public.vlc_scenario WHERE id = ?"), eq("removed-id"));

        assertThat(service.saveScenarios(List.of())).isEmpty();
        verify(jdbcTemplate).update("DELETE FROM public.vlc_scenario");
    }

    @Test
    void migratesLegacyJsonOnceAndRenamesFile() throws Exception {
        Path legacy = tempDir.resolve("vlc-scenarios.json");
        Files.writeString(
                legacy,
                "[{\"id\":\"ok\",\"name\":\"valid\",\"slots\":[{\"movieId\":1,\"uid\":\"u1\",\"startTimeSeconds\":10}]},"
                    + "{\"id\":\"bad\",\"name\":\"\",\"slots\":[]}]",
                StandardCharsets.UTF_8);

        when(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM public.vlc_scenario", Integer.class))
                .thenReturn(0);
        when(jdbcTemplate.query(eq("SELECT id FROM public.vlc_scenario"), any(RowMapper.class)))
                .thenReturn(List.of());

        VlcScenarioService service =
                new VlcScenarioService(
                        jdbcTemplate, transactionTemplate, jsonMapper, FIXED_CLOCK, legacy);
        service.initialize();

        assertThat(Files.exists(legacy)).isFalse();
        assertThat(Files.exists(tempDir.resolve("vlc-scenarios.json.migrated"))).isTrue();
    }

    @Test
    void skipsLegacyMigrationWhenTableAlreadyPopulatedOrFileCorrupt() throws Exception {
        Path legacy = tempDir.resolve("vlc-scenarios.json");
        Files.writeString(legacy, "{corrupt-json", StandardCharsets.UTF_8);

        when(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM public.vlc_scenario", Integer.class))
                .thenReturn(0);
        VlcScenarioService service =
                new VlcScenarioService(
                        jdbcTemplate, transactionTemplate, jsonMapper, FIXED_CLOCK, legacy);
        service.migrateLegacyJsonIfNeeded();
        verify(jdbcTemplate, never()).update(anyString(), any(Object[].class));

        when(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM public.vlc_scenario", Integer.class))
                .thenReturn(2);
        service.migrateLegacyJsonIfNeeded();
        assertThat(Files.exists(legacy)).isTrue();
    }

    @Test
    void rejectsInvalidInputs() {
        VlcScenarioService service =
                new VlcScenarioService(
                        jdbcTemplate, transactionTemplate, jsonMapper, FIXED_CLOCK, (Path) null);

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
                                                        List.of(),
                                                        false,
                                                        List.of(
                                                                new VlcScenarioSlot(
                                                                        1L, "u1", 0))))))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.saveScenarios(
                                        List.of(
                                                new VlcScenarioItem(
                                                        "id1", "empty", "", List.of(), false,
                                                        List.of()))))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.saveScenarios(
                                        List.of(
                                                new VlcScenarioItem(
                                                        "id1",
                                                        "too-many",
                                                        "",
                                                        List.of(),
                                                        false,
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
                                                        List.of(),
                                                        false,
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
                                                        List.of(),
                                                        false,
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
                                                        List.of(),
                                                        false,
                                                        List.of(
                                                                new VlcScenarioSlot(
                                                                        1L, "u", -5))))))
                .isInstanceOf(InvalidRangeException.class);

        doAnswer(
                        inv -> {
                            throw new RuntimeException("db error");
                        })
                .when(jdbcTemplate)
                .execute(anyString());
        service.initialize();
    }
}
