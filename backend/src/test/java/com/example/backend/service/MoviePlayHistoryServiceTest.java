package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.List;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

@ActiveProfiles("test")
@ExtendWith(MockitoExtension.class)
class MoviePlayHistoryServiceTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-31T12:00:00Z"), ZoneOffset.UTC);

    @Mock private JdbcTemplate jdbcTemplate;
    @Mock private TransactionTemplate transactionTemplate;
    @Mock private TransactionStatus transactionStatus;

    private MoviePlayHistoryService service;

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
        service = new MoviePlayHistoryService(jdbcTemplate, transactionTemplate, FIXED_CLOCK);
    }

    @Test
    void recordPlayDeduplicatesWithinBatchTrimsAndNormalizesSource() {
        int inserted =
                service.recordPlay(
                        Arrays.asList(" uid-1 ", "uid-1", "", null, "uid-2"), "SCENARIO");

        assertThat(inserted).isEqualTo(2);
        Timestamp expectedTs = Timestamp.from(FIXED_CLOCK.instant());
        verify(jdbcTemplate, times(1))
                .update(anyString(), eq("uid-1"), eq("scenario"), eq(expectedTs));
        verify(jdbcTemplate, times(1))
                .update(anyString(), eq("uid-2"), eq("scenario"), eq(expectedTs));
        verify(jdbcTemplate, times(1)).update(anyString(), eq(MoviePlayHistoryService.MAX_HISTORY));

        assertThat(service.recordPlay(null, "vlc")).isZero();
        assertThat(service.recordPlay(List.of("  "), "vlc")).isZero();
    }

    @Test
    void normalizeSourceAndDeleteClearAndInitializeBehaveSafely() {
        assertThat(MoviePlayHistoryService.normalizeSource(null)).isEqualTo("vlc");
        assertThat(MoviePlayHistoryService.normalizeSource("  ")).isEqualTo("vlc");
        assertThat(MoviePlayHistoryService.normalizeSource("STREAM")).isEqualTo("stream");
        assertThat(MoviePlayHistoryService.normalizeSource("unknown")).isEqualTo("vlc");

        service.deleteEntry(null);
        service.deleteEntry(0L);
        verify(jdbcTemplate, never()).update(anyString(), any(Long.class));

        service.deleteEntry(42L);
        verify(jdbcTemplate).update("DELETE FROM public.movie_play_history WHERE id = ?", 42L);

        when(jdbcTemplate.update("DELETE FROM public.movie_play_history")).thenReturn(5);
        assertThat(service.clearHistory()).isEqualTo(5);

        service.initialize();
        verify(jdbcTemplate, times(2)).execute(anyString());

        doAnswer(
                        inv -> {
                            throw new RuntimeException("db error");
                        })
                .when(jdbcTemplate)
                .execute(anyString());
        service.initialize();
    }
}
