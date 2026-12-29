package com.example.backend.service;

import com.example.backend.dto.AdminJobResponse;
import com.example.backend.exception.ConflictException;
import com.example.backend.exception.ResourceNotFoundException;
import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class AdminJobService {

    private static final Logger LOG = LoggerFactory.getLogger(AdminJobService.class);
    private static final int MAX_LOG_LINES = 300;
    private static final int MAX_JOB_HISTORY = 20;
    private static final DateTimeFormatter TIME_FMT =
            DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.of("Asia/Tokyo"));

    private final Clock clock;
    private final ExecutorService executor;
    private final ConcurrentHashMap<String, JobState> jobs = new ConcurrentHashMap<>();
    private final AtomicReference<JobState> activeJob = new AtomicReference<>();

    public AdminJobService(Clock clock) {
        this.clock = clock;
        this.executor = Executors.newCachedThreadPool();
    }

    public AdminJobResponse submit(String type, String title, JobTask task) {
        String jobId = UUID.randomUUID().toString().substring(0, 8);
        JobState state = new JobState(jobId, type, title, clock.instant());
        if (!activeJob.compareAndSet(null, state)) {
            JobState current = activeJob.get();
            String currentTitle = current != null ? current.title : title;
            throw new ConflictException("管理ジョブ（" + currentTitle + "）が実行中です。完了または中断後に再実行してください。");
        }

        jobs.put(jobId, state);
        trimHistory();

        JobContext context = new JobContext(state, clock);
        executor.submit(
                () -> {
                    try {
                        context.log("ジョブを開始しました: " + title);
                        Map<String, Object> summary = task.run(context);
                        if (state.cancelRequested.get()) {
                            state.markCancelled(clock.instant(), summary);
                            context.log("キャンセル要求により処理を中断しました。");
                        } else {
                            state.markCompleted(clock.instant(), summary);
                            context.log("ジョブが正常に完了しました。");
                        }
                    } catch (Exception ex) {
                        LOG.warn("Admin job {} ({}) failed: {}", jobId, type, ex.getMessage());
                        state.markFailed(clock.instant(), ex.getMessage());
                        context.log("[ERROR] " + ex.getMessage());
                    } finally {
                        activeJob.compareAndSet(state, null);
                    }
                });

        return state.toResponse();
    }

    public List<AdminJobResponse> listJobs() {
        return jobs.values().stream()
                .sorted(Comparator.comparing(JobState::startedAt).reversed())
                .map(JobState::toResponse)
                .toList();
    }

    public AdminJobResponse getJob(String jobId) {
        JobState state = jobs.get(jobId);
        if (state == null) {
            throw new ResourceNotFoundException("指定された管理ジョブが見つかりません。jobId=" + jobId);
        }
        return state.toResponse();
    }

    public AdminJobResponse cancelJob(String jobId) {
        JobState state = jobs.get(jobId);
        if (state == null) {
            throw new ResourceNotFoundException("指定された管理ジョブが見つかりません。jobId=" + jobId);
        }
        state.requestCancel();
        return state.toResponse();
    }

    @PreDestroy
    public void shutdown() {
        executor.shutdownNow();
    }

    private void trimHistory() {
        if (jobs.size() <= MAX_JOB_HISTORY) {
            return;
        }
        List<JobState> finished =
                jobs.values().stream()
                        .filter(j -> !"RUNNING".equals(j.status))
                        .sorted(Comparator.comparing(JobState::startedAt))
                        .toList();
        int toRemove = jobs.size() - MAX_JOB_HISTORY;
        for (int i = 0; i < Math.min(toRemove, finished.size()); i++) {
            jobs.remove(finished.get(i).jobId);
        }
    }

    @FunctionalInterface
    public interface JobTask {
        Map<String, Object> run(JobContext context) throws Exception;
    }

    public static final class JobContext {
        private final JobState state;
        private final Clock clock;

        JobContext(JobState state, Clock clock) {
            this.state = state;
            this.clock = clock;
        }

        public void setTotal(int total) {
            state.total = Math.max(0, total);
        }

        public void setProcessed(int processed) {
            state.processed = Math.max(0, processed);
        }

        public boolean isCancelled() {
            return state.cancelRequested.get();
        }

        public void log(String message) {
            String line = "[" + TIME_FMT.format(clock.instant()) + "] " + message;
            state.addLog(line);
        }
    }

    static final class JobState {
        private final String jobId;
        private final String type;
        private final String title;
        private final Instant startedAt;
        private final AtomicBoolean cancelRequested = new AtomicBoolean(false);
        private final Deque<String> logs = new ArrayDeque<>();
        private volatile String status = "RUNNING";
        private volatile int processed = 0;
        private volatile int total = 0;
        private volatile Instant finishedAt;
        private volatile String errorMessage;
        private volatile Map<String, Object> summary = Map.of();

        JobState(String jobId, String type, String title, Instant startedAt) {
            this.jobId = jobId;
            this.type = type;
            this.title = title;
            this.startedAt = startedAt;
        }

        Instant startedAt() {
            return startedAt;
        }

        synchronized void addLog(String line) {
            if (logs.size() >= MAX_LOG_LINES) {
                logs.removeFirst();
            }
            logs.addLast(line);
        }

        void requestCancel() {
            cancelRequested.set(true);
        }

        void markCompleted(Instant finished, Map<String, Object> resultSummary) {
            this.summary = resultSummary == null ? Map.of() : new LinkedHashMap<>(resultSummary);
            this.finishedAt = finished;
            this.status = "COMPLETED";
        }

        void markCancelled(Instant finished, Map<String, Object> resultSummary) {
            this.summary = resultSummary == null ? Map.of() : new LinkedHashMap<>(resultSummary);
            this.finishedAt = finished;
            this.status = "CANCELLED";
        }

        void markFailed(Instant finished, String error) {
            this.errorMessage = error;
            this.finishedAt = finished;
            this.status = "FAILED";
        }

        synchronized AdminJobResponse toResponse() {
            return new AdminJobResponse(
                    jobId,
                    type,
                    title,
                    status,
                    processed,
                    total,
                    startedAt,
                    finishedAt,
                    errorMessage,
                    summary,
                    new ArrayList<>(logs));
        }
    }
}
