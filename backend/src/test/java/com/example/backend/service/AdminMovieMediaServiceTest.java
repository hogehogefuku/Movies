package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.AdminJobResponse;
import com.example.backend.dto.MovieRegisterJobRequest;
import com.example.backend.dto.ThumbnailGenerateJobRequest;
import com.example.backend.entity.MovieInfo;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.repository.MovieInfoRepository;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.nio.file.attribute.PosixFilePermission;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.function.Consumer;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionTemplate;

@ActiveProfiles("test")
@ExtendWith(MockitoExtension.class)
class AdminMovieMediaServiceTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-29T05:00:00Z"), ZoneOffset.UTC);

    @Mock private MovieInfoRepository movieInfoRepository;
    @Mock private ThumbnailFailureService thumbnailFailureService;
    @Mock private TransactionTemplate transactionTemplate;
    @Mock private TransactionStatus transactionStatus;

    @TempDir Path tempDir;

    private AdminJobService adminJobService;

    @BeforeEach
    void setUp() {
        adminJobService = new AdminJobService(FIXED_CLOCK);
        lenient().when(thumbnailFailureService.findAllFailedUids()).thenReturn(Set.of());
        lenient()
                .doAnswer(
                        inv -> {
                            Consumer<TransactionStatus> action = inv.getArgument(0);
                            action.accept(transactionStatus);
                            return null;
                        })
                .when(transactionTemplate)
                .executeWithoutResult(any());
    }

    @AfterEach
    void tearDown() {
        adminJobService.shutdown();
    }

    @Test
    void validateParamsRejectsInvalidDayAndMissingUid() {
        AdminMovieMediaService service = createService("/bin/false", "/bin/false");

        assertThatThrownBy(
                        () ->
                                service.validateMovieRegisterParams(
                                        new MovieRegisterJobRequest("day", null, null, null)))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.validateMovieRegisterParams(
                                        new MovieRegisterJobRequest(
                                                "day", null, "not-a-date", null)))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.validateMovieRegisterParams(
                                        new MovieRegisterJobRequest("uid", null, null, "  ")))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.validateThumbnailParams(
                                        new ThumbnailGenerateJobRequest(
                                                "uid", null, null, "", false)))
                .isInstanceOf(InvalidRangeException.class);

        AdminMovieMediaService.NormalizedThumbnailParams uidParams =
                service.validateThumbnailParams(
                        new ThumbnailGenerateJobRequest("uid", null, null, "abc", false));
        assertThat(uidParams.overwrite()).isTrue();
    }

    @Test
    void movieRegisterUpsertsPreservingFlagsAndSupportsUnregisteredMode() throws Exception {
        Path vol2 = tempDir.resolve("Vol2");
        Files.createDirectories(vol2.resolve("Sub"));
        Path existingFile = vol2.resolve("Sub").resolve("old.mp4");
        Path newFile = vol2.resolve("fresh.wmv");
        Files.writeString(existingFile, "video1");
        Files.writeString(newFile, "video2");
        Files.setLastModifiedTime(
                existingFile, FileTime.from(Instant.parse("2026-12-20T00:00:00Z")));
        Files.setLastModifiedTime(newFile, FileTime.from(Instant.parse("2026-12-29T01:00:00Z")));

        Path fakeFfprobe = createFakeFfprobe("1845.7");
        String existingUid =
                AdminMaintenanceService.sha512Hex("\\\\192.168.1.50\\Vol2\\Sub\\old.mp4");
        MovieInfo existingInfo =
                new MovieInfo(
                        existingUid,
                        "old.mp4",
                        "\\\\192.168.1.50\\Vol2\\Sub\\old.mp4",
                        LocalDate.of(2026, 12, 1),
                        1,
                        1,
                        100);
        when(movieInfoRepository.findAll()).thenReturn(List.of(existingInfo));

        AdminMovieMediaService service = createService("/bin/false", fakeFfprobe.toString());

        AdminJobResponse allJob =
                service.startMovieRegisterJob(new MovieRegisterJobRequest("all", null, null, null));
        AdminJobResponse allDone = waitUntilFinished(allJob.jobId());
        assertThat(allDone.status()).isEqualTo("COMPLETED");
        assertThat(allDone.summary()).containsEntry("scannedFiles", 2);
        assertThat(allDone.summary()).containsEntry("inserted", 1);
        assertThat(allDone.summary()).containsEntry("updated", 1);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<MovieInfo>> captor = ArgumentCaptor.forClass(List.class);
        verify(movieInfoRepository).saveAll(captor.capture());
        MovieInfo updatedExisting =
                captor.getValue().stream()
                        .filter(m -> m.getUid().equals(existingUid))
                        .findFirst()
                        .orElseThrow();
        assertThat(updatedExisting.getDuration()).isEqualTo(1845);
        assertThat(updatedExisting.getUncensoredFlag()).isEqualTo(1);
        assertThat(updatedExisting.getMosaicRemovalFlag()).isEqualTo(1);

        // Unregistered mode skips existingUid and only processes fresh.wmv
        AdminJobResponse unregJob =
                service.startMovieRegisterJob(
                        new MovieRegisterJobRequest("unregistered", null, null, null));
        AdminJobResponse unregDone = waitUntilFinished(unregJob.jobId());
        assertThat(unregDone.status()).isEqualTo("COMPLETED");
        assertThat(unregDone.summary()).containsEntry("scannedFiles", 1);
        assertThat(unregDone.summary()).containsEntry("inserted", 1);
    }

    @Test
    void thumbnailGenerateCreates3x10GridJpegSkipsExistingAndSupportsUidOverwrite()
            throws Exception {
        Path vol2 = tempDir.resolve("Vol2");
        Path thumbsDir = tempDir.resolve("Thumbs");
        Files.createDirectories(vol2);
        Files.createDirectories(thumbsDir);

        Path videoFile = vol2.resolve("sample.mp4");
        Files.writeString(videoFile, "dummy-video");
        String uid = AdminMaintenanceService.sha512Hex("\\\\192.168.1.50\\Vol2\\sample.mp4");

        Path sampleFrame = createSampleJpeg(640, 360);
        Path fakeFfprobe = createFakeFfprobe("620.0");
        Path fakeFfmpeg = createFakeFfmpeg(sampleFrame);

        MovieInfo movie =
                new MovieInfo(
                        uid,
                        "sample.mp4",
                        "\\\\192.168.1.50\\Vol2\\sample.mp4",
                        LocalDate.of(2026, 12, 29),
                        0,
                        0,
                        620);
        when(movieInfoRepository.findAll()).thenReturn(List.of(movie));

        AdminMovieMediaService service =
                createService(fakeFfmpeg.toString(), fakeFfprobe.toString());

        // 1. missing mode generates 3x10 grid thumbnail (960 x 1800)
        AdminJobResponse missingJob =
                service.startThumbnailGenerateJob(
                        new ThumbnailGenerateJobRequest("missing", null, null, null, false));
        AdminJobResponse missingDone = waitUntilFinished(missingJob.jobId());
        assertThat(missingDone.status()).isEqualTo("COMPLETED");
        assertThat(missingDone.summary()).containsEntry("createdThumbnails", 1);

        Path outThumb = thumbsDir.resolve(uid + ".jpg");
        assertThat(Files.isRegularFile(outThumb)).isTrue();
        BufferedImage grid = ImageIO.read(outThumb.toFile());
        assertThat(grid.getWidth()).isEqualTo(960);
        assertThat(grid.getHeight()).isEqualTo(1800);

        // 2. all mode without overwrite skips existing
        AdminJobResponse skipJob =
                service.startThumbnailGenerateJob(
                        new ThumbnailGenerateJobRequest("all", null, null, null, false));
        AdminJobResponse skipDone = waitUntilFinished(skipJob.jobId());
        assertThat(skipDone.status()).isEqualTo("COMPLETED");
        assertThat(skipDone.summary()).containsEntry("skippedThumbnails", 1);
        assertThat(skipDone.summary()).containsEntry("createdThumbnails", 0);

        // 3. uid mode forces regeneration
        AdminJobResponse uidJob =
                service.startThumbnailGenerateJob(
                        new ThumbnailGenerateJobRequest("uid", null, null, uid, false));
        AdminJobResponse uidDone = waitUntilFinished(uidJob.jobId());
        assertThat(uidDone.status()).isEqualTo("COMPLETED");
        assertThat(uidDone.summary()).containsEntry("createdThumbnails", 1);
    }

    @Test
    void comboJobRunsRegisterThenMissingThumbnails() throws Exception {
        Path vol2 = tempDir.resolve("Vol2");
        Files.createDirectories(vol2);
        Files.writeString(vol2.resolve("combo.mp4"), "video");

        Path sampleFrame = createSampleJpeg(320, 180);
        Path fakeFfprobe = createFakeFfprobe("120.0");
        Path fakeFfmpeg = createFakeFfmpeg(sampleFrame);

        when(movieInfoRepository.findAll()).thenReturn(List.of());

        AdminMovieMediaService service =
                createService(fakeFfmpeg.toString(), fakeFfprobe.toString());

        AdminJobResponse job =
                service.startMovieRegisterAndThumbnailsJob(
                        new MovieRegisterJobRequest("all", null, null, null));
        AdminJobResponse done = waitUntilFinished(job.jobId());

        assertThat(done.status()).isEqualTo("COMPLETED");
        assertThat(done.summary()).containsEntry("scannedFiles", 1);
        assertThat(done.summary()).containsEntry("inserted", 1);
        assertThat(done.summary()).containsKey("createdThumbnails");
    }

    @Test
    void movieScanFiltersByDaysDayUidIgnoredDirsAndHandlesProbeFailures() throws Exception {
        Path vol2 = tempDir.resolve("Vol2");
        Files.createDirectories(vol2.resolve("@eaDir"));
        Files.createDirectories(vol2.resolve("Normal"));
        Path recent = vol2.resolve("Normal").resolve("recent.mp4");
        Path old = vol2.resolve("Normal").resolve("old.avi");
        Path hidden = vol2.resolve("Normal").resolve(".hidden.mp4");
        Path ignored = vol2.resolve("@eaDir").resolve("skip.mp4");
        Path noExt = vol2.resolve("Normal").resolve("README");
        Files.writeString(recent, "v1");
        Files.writeString(old, "v2");
        Files.writeString(hidden, "v3");
        Files.writeString(ignored, "v4");
        Files.writeString(noExt, "txt");

        // FIXED_CLOCK is 2026-12-29T05:00:00Z (2026-12-29 14:00 JST)
        Files.setLastModifiedTime(recent, FileTime.from(Instant.parse("2026-12-29T01:00:00Z")));
        Files.setLastModifiedTime(old, FileTime.from(Instant.parse("2026-12-10T01:00:00Z")));

        Path naFfprobe = createFakeFfprobe("N/A");
        AdminMovieMediaService service = createService("/nonexistent/ffmpeg", naFfprobe.toString());

        // probeDurationSeconds returns 0 on N/A and on missing binary
        assertThat(service.probeDurationSeconds(recent)).isZero();
        assertThat(service.generateGridThumbnail(recent, tempDir.resolve("out.jpg"), null))
                .isFalse();
        assertThat(service.extractFrameAt(recent, 1.0)).isNull();

        when(movieInfoRepository.findAll()).thenReturn(List.of());

        // days=1 picks only recent.mp4
        AdminJobResponse daysDone =
                waitUntilFinished(
                        service.startMovieRegisterJob(
                                        new MovieRegisterJobRequest("days", 1, null, null))
                                .jobId());
        assertThat(daysDone.summary()).containsEntry("scannedFiles", 1);

        // day=2026-12-10 picks only old.avi
        AdminJobResponse dayDone =
                waitUntilFinished(
                        service.startMovieRegisterJob(
                                        new MovieRegisterJobRequest(
                                                "day", null, "2026-12-10", null))
                                .jobId());
        assertThat(dayDone.summary()).containsEntry("scannedFiles", 1);

        // uid mode finds exact file
        String oldUid =
                AdminMaintenanceService.sha512Hex("\\\\192.168.1.50\\Vol2\\Normal\\old.avi");
        AdminJobResponse uidDone =
                waitUntilFinished(
                        service.startMovieRegisterJob(
                                        new MovieRegisterJobRequest("uid", null, null, oldUid))
                                .jobId());
        assertThat(uidDone.summary()).containsEntry("scannedFiles", 1);

        // Thumbnail days / day mode with missing ffmpeg records failure gracefully
        AdminJobResponse thumbDayDone =
                waitUntilFinished(
                        service.startThumbnailGenerateJob(
                                        new ThumbnailGenerateJobRequest(
                                                "day", null, "2026-12-29", null, false))
                                .jobId());
        assertThat(thumbDayDone.status()).isEqualTo("COMPLETED");
        assertThat(thumbDayDone.summary()).containsEntry("failedThumbnails", 1);
        verify(thumbnailFailureService).recordFailure(any(), any());

        // Excluded failed UIDs are automatically skipped in missing mode
        MovieInfo failedPrev =
                new MovieInfo(
                        "u-failed-prev",
                        "FailedPrev",
                        "\\\\192.168.1.50\\Vol2\\Normal\\recent.mp4",
                        LocalDate.now(),
                        0,
                        0,
                        0);
        when(thumbnailFailureService.findAllFailedUids()).thenReturn(Set.of("u-failed-prev"));
        when(movieInfoRepository.findAll()).thenReturn(List.of(failedPrev));
        AdminJobResponse skippedFailedDone =
                waitUntilFinished(
                        service.startThumbnailGenerateJob(
                                        new ThumbnailGenerateJobRequest(
                                                "missing", null, null, null, false))
                                .jobId());
        assertThat(skippedFailedDone.status()).isEqualTo("COMPLETED");
        assertThat(skippedFailedDone.summary()).containsEntry("targetThumbnails", 0);
        when(thumbnailFailureService.findAllFailedUids()).thenReturn(Set.of());

        // Missing mode with empty path & missing file skips cleanly
        MovieInfo badPath = new MovieInfo("u-bad", "Bad", "", LocalDate.now(), 0, 0, 0);
        MovieInfo missingFile =
                new MovieInfo(
                        "u-miss",
                        "Miss",
                        "\\\\192.168.1.50\\Vol2\\does-not-exist.mp4",
                        LocalDate.now(),
                        0,
                        0,
                        0);
        when(movieInfoRepository.findAll()).thenReturn(List.of(badPath, missingFile));
        AdminJobResponse missDone =
                waitUntilFinished(
                        service.startThumbnailGenerateJob(
                                        new ThumbnailGenerateJobRequest(
                                                "missing", null, null, null, false))
                                .jobId());
        assertThat(missDone.status()).isEqualTo("COMPLETED");
        assertThat(missDone.summary()).containsEntry("targetThumbnails", 0);
    }

    @Test
    void runProcessCaptureStdoutTerminatesHungProcessOnTimeout() throws Exception {
        Path hangingScript = tempDir.resolve("hang.sh");
        Files.writeString(hangingScript, "#!/bin/sh\nsleep 30\n", StandardCharsets.UTF_8);
        makeExecutable(hangingScript);

        AdminMovieMediaService service = createService(hangingScript.toString(), "/bin/false");
        long startNanos = System.nanoTime();
        byte[] result =
                service.runProcessCaptureStdout(List.of(hangingScript.toString()), 400L, null);
        long elapsedMillis = (System.nanoTime() - startNanos) / 1_000_000L;

        assertThat(result).isNull();
        assertThat(elapsedMillis).isLessThan(5000L);
    }

    private AdminMovieMediaService createService(String ffmpegPath, String ffprobePath) {
        MediaProperties props =
                new MediaProperties(
                        List.of(
                                new MediaProperties.PathMapping(
                                        "\\\\192.168.1.50\\Vol2",
                                        tempDir.resolve("Vol2").toString())),
                        1024L,
                        ffmpegPath,
                        ffprobePath,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        tempDir.resolve("Thumbs").toString(),
                        List.of("//192.168.1.50/Vol2"));
        MovieStreamService streamService = new MovieStreamService(movieInfoRepository, props);
        return new AdminMovieMediaService(
                adminJobService,
                movieInfoRepository,
                streamService,
                thumbnailFailureService,
                props,
                transactionTemplate,
                FIXED_CLOCK);
    }

    private Path createFakeFfprobe(String durationText) throws IOException {
        Path script = tempDir.resolve("fake-ffprobe.sh");
        Files.writeString(
                script,
                "#!/bin/sh\nprintf '%s\\n' '" + durationText + "'\n",
                StandardCharsets.UTF_8);
        makeExecutable(script);
        return script;
    }

    private Path createFakeFfmpeg(Path sampleJpeg) throws IOException {
        Path script = tempDir.resolve("fake-ffmpeg.sh");
        Files.writeString(
                script,
                "#!/bin/sh\ncat '" + sampleJpeg.toAbsolutePath() + "'\n",
                StandardCharsets.UTF_8);
        makeExecutable(script);
        return script;
    }

    private Path createSampleJpeg(int width, int height) throws IOException {
        Path jpeg = tempDir.resolve("sample-frame.jpg");
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setColor(Color.BLUE);
        g.fillRect(0, 0, width, height);
        g.dispose();
        ImageIO.write(img, "jpg", jpeg.toFile());
        return jpeg;
    }

    private void makeExecutable(Path script) throws IOException {
        Files.setPosixFilePermissions(
                script,
                Set.of(
                        PosixFilePermission.OWNER_READ,
                        PosixFilePermission.OWNER_WRITE,
                        PosixFilePermission.OWNER_EXECUTE));
    }

    private AdminJobResponse waitUntilFinished(String jobId) throws InterruptedException {
        for (int i = 0; i < 200; i++) {
            AdminJobResponse res = adminJobService.getJob(jobId);
            if (!"RUNNING".equals(res.status())) {
                return res;
            }
            Thread.sleep(15L);
        }
        return adminJobService.getJob(jobId);
    }
}
