package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.backend.dto.AdminJobResponse;
import com.example.backend.exception.ConflictException;
import com.example.backend.exception.ResourceNotFoundException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.ActiveProfiles;

@ActiveProfiles("test")
class AdminJobServiceTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-29T05:00:00Z"), ZoneOffset.UTC);

    private final AdminJobService service = new AdminJobService(FIXED_CLOCK);

    @AfterEach
    void tearDown() {
        service.shutdown();
    }

    @Test
    void submitRunsTaskToCompletionAndRejectsConcurrentSameType() throws Exception {
        CountDownLatch started = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);

        AdminJobResponse running =
                service.submit(
                        "demo-job",
                        "デモジョブ",
                        ctx -> {
                            ctx.setTotal(2);
                            started.countDown();
                            release.await(5, TimeUnit.SECONDS);
                            ctx.setProcessed(2);
                            ctx.log("処理完了");
                            return Map.of("count", 2);
                        });

        assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
        assertThat(running.type()).isEqualTo("demo-job");
        assertThat(running.logs()).anyMatch(l -> l.contains("ジョブを開始しました: デモジョブ"));

        assertThatThrownBy(() -> service.submit("demo-job", "重複ジョブ", ctx -> Map.of()))
                .isInstanceOf(ConflictException.class);
        assertThatThrownBy(() -> service.submit("other-job", "別種別ジョブ", ctx -> Map.of()))
                .isInstanceOf(ConflictException.class);

        release.countDown();
        AdminJobResponse done = waitUntilFinished(running.jobId());
        assertThat(done.status()).isEqualTo("COMPLETED");
        assertThat(done.processed()).isEqualTo(2);
        assertThat(done.total()).isEqualTo(2);
        assertThat(done.summary()).containsEntry("count", 2);
        assertThat(done.logs()).anyMatch(l -> l.contains("処理完了"));
        assertThat(service.listJobs()).extracting(AdminJobResponse::jobId).contains(done.jobId());
    }

    @Test
    void cancelAndFailureAndNotFoundAreHandledCleanly() throws Exception {
        CountDownLatch started = new CountDownLatch(1);
        AdminJobResponse cancellable =
                service.submit(
                        "cancel-job",
                        "キャンセルテスト",
                        ctx -> {
                            started.countDown();
                            long deadline = System.currentTimeMillis() + 5000L;
                            while (!ctx.isCancelled() && System.currentTimeMillis() < deadline) {
                                Thread.sleep(10L);
                            }
                            return Map.of("cancelled", ctx.isCancelled());
                        });

        assertThat(started.await(5, TimeUnit.SECONDS)).isTrue();
        service.cancelJob(cancellable.jobId());
        AdminJobResponse cancelled = waitUntilFinished(cancellable.jobId());
        assertThat(cancelled.status()).isEqualTo("CANCELLED");

        AdminJobResponse failing =
                service.submit(
                        "fail-job",
                        "失敗テスト",
                        ctx -> {
                            throw new IllegalStateException("boom");
                        });
        AdminJobResponse failed = waitUntilFinished(failing.jobId());
        assertThat(failed.status()).isEqualTo("FAILED");
        assertThat(failed.errorMessage()).isEqualTo("boom");

        assertThatThrownBy(() -> service.getJob("missing-id"))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.cancelJob("missing-id"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    private AdminJobResponse waitUntilFinished(String jobId) throws InterruptedException {
        for (int i = 0; i < 200; i++) {
            AdminJobResponse res = service.getJob(jobId);
            if (!"RUNNING".equals(res.status())) {
                return res;
            }
            Thread.sleep(15L);
        }
        return service.getJob(jobId);
    }
}
