package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.AdminJobResponse;
import com.example.backend.dto.AdminStatusResponse;
import com.example.backend.dto.MovieCleanupExecuteResponse;
import com.example.backend.dto.PictureRegisterJobRequest;
import com.example.backend.dto.ThumbnailDeleteOrphansResponse;
import com.example.backend.dto.ThumbnailDiffResponse;
import com.example.backend.entity.MovieInfo;
import com.example.backend.entity.MovieStats;
import com.example.backend.entity.PictureInfo;
import com.example.backend.entity.PictureStats;
import com.example.backend.exception.ConflictException;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.repository.MovieInfoRepository;
import com.example.backend.repository.MovieStatsRepository;
import com.example.backend.repository.PictureInfoRepository;
import com.example.backend.repository.PictureStatsRepository;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Set;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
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
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

@ActiveProfiles("test")
@ExtendWith(MockitoExtension.class)
class AdminMaintenanceServiceTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-29T05:00:00Z"), ZoneOffset.UTC);

    @Mock private MovieInfoRepository movieInfoRepository;
    @Mock private MovieStatsRepository movieStatsRepository;
    @Mock private PictureInfoRepository pictureInfoRepository;
    @Mock private PictureStatsRepository pictureStatsRepository;
    @Mock private ThumbnailFailureService thumbnailFailureService;
    @Mock private TransactionTemplate transactionTemplate;
    @Mock private TransactionStatus transactionStatus;

    @TempDir Path tempDir;

    private AdminJobService adminJobService;

    @BeforeEach
    void setUp() {
        adminJobService = new AdminJobService(FIXED_CLOCK);
        lenient()
                .when(transactionTemplate.execute(any()))
                .thenAnswer(
                        inv -> {
                            TransactionCallback<?> callback = inv.getArgument(0);
                            return callback.doInTransaction(transactionStatus);
                        });
    }

    @AfterEach
    void tearDown() {
        adminJobService.shutdown();
    }

    @Test
    void buildUncPathAndSha512MatchPythonConvention() {
        String unc =
                AdminMaintenanceService.buildUncPath("//192.168.1.50/Vol1/Pictures", "AlbumA/Sub");
        assertThat(unc).isEqualTo("\\\\192.168.1.50\\Vol1\\Pictures\\AlbumA\\Sub");

        String rootOnly = AdminMaintenanceService.buildUncPath("//192.168.1.50/Vol2/", "");
        assertThat(rootOnly).isEqualTo("\\\\192.168.1.50\\Vol2");

        // SHA-512 of "abc"
        assertThat(AdminMaintenanceService.sha512Hex("abc"))
                .hasSize(128)
                .startsWith("ddaf35a193617abacc417349ae204131");
    }

    @Test
    void getStatusCountsRepositoriesZipsAndThumbnails() throws Exception {
        Path picsRoot = tempDir.resolve("Vol1").resolve("Pictures");
        Path thumbsDir = tempDir.resolve("Thumbs");
        Files.createDirectories(picsRoot);
        Files.createDirectories(thumbsDir);
        Files.write(picsRoot.resolve("book1.zip"), new byte[] {1});
        Files.write(picsRoot.resolve("book2.ZIP"), new byte[] {2});
        Files.write(thumbsDir.resolve("u1.jpg"), new byte[] {3});
        Files.write(thumbsDir.resolve("readme.txt"), new byte[] {4});

        when(movieInfoRepository.count()).thenReturn(10L);
        when(movieStatsRepository.count()).thenReturn(8L);
        when(pictureInfoRepository.count()).thenReturn(5L);
        when(pictureStatsRepository.count()).thenReturn(3L);

        AdminMaintenanceService service = createService(thumbsDir, List.of("//192.168.1.50/Vol2"));
        AdminStatusResponse status = service.getStatus();

        assertThat(status.movieCount()).isEqualTo(10L);
        assertThat(status.movieStatsCount()).isEqualTo(8L);
        assertThat(status.pictureCount()).isEqualTo(5L);
        assertThat(status.pictureStatsCount()).isEqualTo(3L);
        assertThat(status.pendingZipCount()).isEqualTo(2);
        assertThat(status.thumbnailCount()).isEqualTo(1L);
        assertThat(status.picturesRootAccessible()).isTrue();
        assertThat(status.thumbnailsDirAccessible()).isTrue();
    }

    @Test
    void pictureUnzipExtractsFlatteningWrapperSkipsExistingAndMovesToWork() throws Exception {
        Path picsRoot = tempDir.resolve("Vol1").resolve("Pictures");
        Path workDir = tempDir.resolve("Vol1").resolve("Pictures_WORK");
        Files.createDirectories(picsRoot);
        Files.createDirectories(picsRoot.resolve("AlreadyExists"));

        createZip(
                picsRoot.resolve("NewBook.zip"),
                List.of(
                        new ZipEntrySpec("NewBook/001.jpg", "img1"),
                        new ZipEntrySpec("NewBook/002.jpg", "img2"),
                        new ZipEntrySpec("__MACOSX/._001.jpg", "mac-junk")));
        createZip(
                picsRoot.resolve("AlreadyExists.zip"),
                List.of(new ZipEntrySpec("001.jpg", "skip-me")));
        createZip(picsRoot.resolve("Evil.zip"), List.of(new ZipEntrySpec("../escape.jpg", "bad")));

        AdminMaintenanceService service =
                createService(tempDir.resolve("Thumbs"), List.of("//192.168.1.50/Vol2"));

        AdminJobResponse job = service.startPictureUnzipJob();
        AdminJobResponse done = waitUntilFinished(job.jobId());

        assertThat(done.status()).isEqualTo("COMPLETED");
        assertThat(done.summary()).containsEntry("extracted", 1);
        assertThat(done.summary()).containsEntry("skippedExisting", 1);
        assertThat(done.summary()).containsEntry("failed", 1);
        assertThat(done.summary()).containsEntry("movedZips", 1);
        assertThat(Files.isRegularFile(picsRoot.resolve("NewBook").resolve("001.jpg"))).isTrue();
        assertThat(Files.exists(picsRoot.resolve("NewBook").resolve("NewBook"))).isFalse();
        assertThat(Files.exists(picsRoot.resolve("NewBook.zip"))).isFalse();
        assertThat(Files.isRegularFile(workDir.resolve("NewBook.zip"))).isTrue();
        // Existing folder zip left untouched
        assertThat(Files.isRegularFile(picsRoot.resolve("AlreadyExists.zip"))).isTrue();
        // Zip-slip target did not create partial folder
        assertThat(Files.exists(picsRoot.resolve("Evil"))).isFalse();
    }

    @Test
    void pictureRegisterUpsertsPreservesStartPageCoverAndPrunesStale() throws Exception {
        Path picsRoot = tempDir.resolve("Vol1").resolve("Pictures");
        Path albumA = picsRoot.resolve("AlbumA");
        Path albumB = picsRoot.resolve("AlbumB");
        Files.createDirectories(albumA);
        Files.createDirectories(albumB);
        Files.write(albumA.resolve("1.jpg"), new byte[] {1});
        Files.write(albumA.resolve("2.jpg"), new byte[] {2});
        Files.write(albumB.resolve("1.png"), new byte[] {3});
        Files.setLastModifiedTime(albumB, FileTime.from(Instant.parse("2026-12-20T00:00:00Z")));
        Files.setLastModifiedTime(
                albumB.resolve("1.png"), FileTime.from(Instant.parse("2026-12-20T00:00:00Z")));

        String uidA = AdminMaintenanceService.sha512Hex("\\\\192.168.1.50\\Vol1\\Pictures\\AlbumA");
        PictureInfo existingA =
                new PictureInfo(
                        uidA,
                        "OldTitle",
                        "\\\\192.168.1.50\\Vol1\\Pictures\\AlbumA",
                        "AlbumA",
                        "AlbumA/1.jpg",
                        1,
                        LocalDate.of(2026, 12, 1));
        PictureInfo stale =
                new PictureInfo(
                        "stale-uid",
                        "Deleted",
                        "\\\\192.168.1.50\\Vol1\\Pictures\\Deleted",
                        "Deleted",
                        "Deleted/1.jpg",
                        1,
                        LocalDate.of(2026, 12, 1));
        PictureStats statsA = new PictureStats(uidA, "Author", 2, 5, "kw", 2, null);

        when(pictureInfoRepository.findAll()).thenReturn(List.of(existingA, stale));
        when(pictureStatsRepository.findAll()).thenReturn(List.of(statsA));
        when(pictureInfoRepository.deleteByUidIn(List.of("stale-uid"))).thenReturn(1);

        AdminMaintenanceService service =
                createService(tempDir.resolve("Thumbs"), List.of("//192.168.1.50/Vol2"));

        // Invalid params rejected synchronously
        assertThatThrownBy(
                        () ->
                                service.startPictureRegisterJob(
                                        new PictureRegisterJobRequest("days", 1, null, true)))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.startPictureRegisterJob(
                                        new PictureRegisterJobRequest("day", null, null, false)))
                .isInstanceOf(InvalidRangeException.class);

        AdminJobResponse job =
                service.startPictureRegisterJob(
                        new PictureRegisterJobRequest("all", null, null, true));
        AdminJobResponse done = waitUntilFinished(job.jobId());

        assertThat(done.status()).isEqualTo("COMPLETED");
        assertThat(done.summary()).containsEntry("scannedFolders", 2);
        assertThat(done.summary()).containsEntry("inserted", 1);
        assertThat(done.summary()).containsEntry("updated", 1);
        assertThat(done.summary()).containsEntry("pruned", 1);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<PictureInfo>> captor = ArgumentCaptor.forClass(List.class);
        verify(pictureInfoRepository).saveAll(captor.capture());
        PictureInfo updatedA =
                captor.getValue().stream()
                        .filter(p -> p.getUid().equals(uidA))
                        .findFirst()
                        .orElseThrow();
        assertThat(updatedA.getCoverImage()).isEqualTo("AlbumA/2.jpg");
        assertThat(updatedA.getPageCount()).isEqualTo(2);
    }

    @Test
    void thumbnailDiffAndDeleteOrphansWorkSafely() throws Exception {
        Path thumbsDir = tempDir.resolve("Thumbs");
        Files.createDirectories(thumbsDir);
        Files.write(thumbsDir.resolve("uid-match.jpg"), new byte[] {1});
        Files.write(thumbsDir.resolve("uid-orphan.jpg"), new byte[] {2});

        MovieInfo matched =
                new MovieInfo("uid-match", "Matched", "/a.mp4", LocalDate.now(), 0, 0, 100);
        MovieInfo missing =
                new MovieInfo("uid-missing", "Missing", "/b.mp4", LocalDate.now(), 0, 0, 100);
        MovieInfo excluded =
                new MovieInfo("uid-failed", "Failed", "/c.wmv", LocalDate.now(), 0, 0, 100);
        when(movieInfoRepository.findAll()).thenReturn(List.of(matched, missing, excluded));
        when(thumbnailFailureService.findAllFailedUids()).thenReturn(Set.of("uid-failed"));

        AdminMaintenanceService service = createService(thumbsDir, List.of("//192.168.1.50/Vol2"));

        ThumbnailDiffResponse diff = service.getThumbnailDiff();
        assertThat(diff.dbCount()).isEqualTo(3);
        assertThat(diff.fileCount()).isEqualTo(2);
        assertThat(diff.matchedCount()).isEqualTo(1);
        assertThat(diff.missingCount()).isEqualTo(1);
        assertThat(diff.excludedCount()).isEqualTo(1);
        assertThat(diff.missingItems()).extracting("uid").containsExactly("uid-missing");
        assertThat(diff.orphanedCount()).isEqualTo(1);
        assertThat(diff.orphanedItems().get(0).fileName()).isEqualTo("uid-orphan.jpg");

        ThumbnailDeleteOrphansResponse del = service.deleteOrphanedThumbnails();
        assertThat(del.deletedCount()).isEqualTo(1);
        assertThat(del.failedCount()).isZero();
        assertThat(Files.exists(thumbsDir.resolve("uid-orphan.jpg"))).isFalse();
        assertThat(Files.exists(thumbsDir.resolve("uid-match.jpg"))).isTrue();

        AdminMaintenanceService missingDirSvc =
                createService(tempDir.resolve("NoSuchThumbs"), List.of("//192.168.1.50/Vol2"));
        assertThatThrownBy(missingDirSvc::getThumbnailDiff)
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void movieCleanupScanAndExecuteProtectAgainstUnscannedAndDeleteStaleRecords() throws Exception {
        Path vol2 = tempDir.resolve("Vol2");
        Files.createDirectories(vol2.resolve("Sub"));
        Files.writeString(vol2.resolve("Sub").resolve("keep.mp4"), "video");
        Files.writeString(vol2.resolve("unreg.wmv"), "video2");

        String keepUid = AdminMaintenanceService.sha512Hex("\\\\192.168.1.50\\Vol2\\Sub\\keep.mp4");
        MovieInfo keepMovie =
                new MovieInfo(
                        keepUid,
                        "Keep",
                        "\\\\192.168.1.50\\Vol2\\Sub\\keep.mp4",
                        LocalDate.now(),
                        0,
                        0,
                        100);
        MovieInfo staleMovie =
                new MovieInfo(
                        "stale-movie-uid",
                        "Stale",
                        "\\\\192.168.1.50\\Vol2\\gone.mp4",
                        LocalDate.now(),
                        0,
                        0,
                        100);
        MovieStats staleStats = new MovieStats("stale-movie-uid", 5, 3, "kw");

        when(movieInfoRepository.findAll()).thenReturn(List.of(keepMovie, staleMovie));
        when(movieStatsRepository.findAll()).thenReturn(List.of(staleStats));
        when(movieInfoRepository.deleteByUidIn(List.of("stale-movie-uid"))).thenReturn(1);
        when(movieStatsRepository.deleteByUidIn(List.of("stale-movie-uid"))).thenReturn(1);

        AdminMaintenanceService service =
                createService(tempDir.resolve("Thumbs"), List.of("//192.168.1.50/Vol2"));

        // Execute without prior scan must fail with 409
        assertThatThrownBy(service::executeMovieCleanup).isInstanceOf(ConflictException.class);

        AdminJobResponse scanJob = service.startMovieCleanupScanJob();
        AdminJobResponse done = waitUntilFinished(scanJob.jobId());

        assertThat(done.status()).isEqualTo("COMPLETED");
        assertThat(done.summary()).containsEntry("diskFileCount", 2);
        assertThat(done.summary()).containsEntry("missingMovieInfoCount", 1);
        assertThat(done.summary()).containsEntry("missingMovieStatsCount", 1);
        assertThat(done.summary()).containsEntry("unregisteredFileCount", 1);
        assertThat(done.summary()).containsEntry("canExecuteDelete", true);

        MovieCleanupExecuteResponse execRes = service.executeMovieCleanup();
        assertThat(execRes.deletedMovieInfoCount()).isEqualTo(1);
        assertThat(execRes.deletedMovieStatsCount()).isEqualTo(1);

        // Second execute must fail because snapshot was cleared
        assertThatThrownBy(service::executeMovieCleanup).isInstanceOf(ConflictException.class);
    }

    @Test
    void pictureRegisterDaysDayAndUnzipComboCoverRemainingBranches() throws Exception {
        Path picsRoot = tempDir.resolve("Vol1").resolve("Pictures");
        Path albumRecent = picsRoot.resolve("RecentBook");
        Path albumOld = picsRoot.resolve("OldBook");
        Files.createDirectories(albumRecent);
        Files.createDirectories(albumOld);
        Files.createDirectories(picsRoot.resolve("@eaDir"));
        Files.write(albumRecent.resolve("1.jpg"), new byte[] {1});
        Files.write(albumOld.resolve("1.jpg"), new byte[] {2});
        Files.write(albumOld.resolve("Thumbs.db"), new byte[] {3});
        Files.setLastModifiedTime(
                albumRecent, FileTime.from(Instant.parse("2026-12-29T01:00:00Z")));
        Files.setLastModifiedTime(
                albumRecent.resolve("1.jpg"), FileTime.from(Instant.parse("2026-12-29T01:00:00Z")));
        Files.setLastModifiedTime(albumOld, FileTime.from(Instant.parse("2026-12-15T01:00:00Z")));
        Files.setLastModifiedTime(
                albumOld.resolve("1.jpg"), FileTime.from(Instant.parse("2026-12-15T01:00:00Z")));

        when(pictureInfoRepository.findAll()).thenReturn(List.of());
        when(pictureStatsRepository.findAll()).thenReturn(List.of());

        AdminMaintenanceService service =
                createService(tempDir.resolve("Thumbs"), List.of("//192.168.1.50/Vol2"));

        AdminJobResponse daysDone =
                waitUntilFinished(
                        service.startPictureRegisterJob(
                                        new PictureRegisterJobRequest("days", 1, null, false))
                                .jobId());
        assertThat(daysDone.summary()).containsEntry("scannedFolders", 1);

        AdminJobResponse dayDone =
                waitUntilFinished(
                        service.startPictureRegisterJob(
                                        new PictureRegisterJobRequest(
                                                "day", null, "2026-12-15", false))
                                .jobId());
        assertThat(dayDone.summary()).containsEntry("scannedFolders", 1);

        AdminJobResponse emptyDayDone =
                waitUntilFinished(
                        service.startPictureRegisterJob(
                                        new PictureRegisterJobRequest(
                                                "day", null, "2020-01-01", false))
                                .jobId());
        assertThat(emptyDayDone.summary()).containsEntry("scannedFolders", 0);

        AdminJobResponse comboDone =
                waitUntilFinished(service.startPictureUnzipAndRegisterJob().jobId());
        assertThat(comboDone.status()).isEqualTo("COMPLETED");
        assertThat(comboDone.summary()).containsEntry("totalZips", 0);
        assertThat(comboDone.summary()).containsEntry("scannedFolders", 2);
    }

    private AdminMaintenanceService createService(Path thumbsDir, List<String> movieScanRoots) {
        MediaProperties props =
                new MediaProperties(
                        List.of(
                                new MediaProperties.PathMapping(
                                        "\\\\192.168.1.50\\Vol1",
                                        tempDir.resolve("Vol1").toString()),
                                new MediaProperties.PathMapping(
                                        "\\\\192.168.1.50\\Vol2",
                                        tempDir.resolve("Vol2").toString())),
                        1024L,
                        "/nonexistent/ffmpeg",
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        "//192.168.1.50/Vol1/Pictures",
                        320,
                        "//192.168.1.50/Vol1/Pictures_WORK",
                        thumbsDir.toString(),
                        movieScanRoots);
        MovieStreamService streamService = new MovieStreamService(movieInfoRepository, props);
        return new AdminMaintenanceService(
                adminJobService,
                movieInfoRepository,
                movieStatsRepository,
                pictureInfoRepository,
                pictureStatsRepository,
                thumbnailFailureService,
                streamService,
                props,
                transactionTemplate,
                FIXED_CLOCK);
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

    private void createZip(Path zipPath, List<ZipEntrySpec> entries) throws IOException {
        try (ZipOutputStream zos = new ZipOutputStream(Files.newOutputStream(zipPath))) {
            for (ZipEntrySpec spec : entries) {
                zos.putNextEntry(new ZipEntry(spec.name()));
                zos.write(spec.content().getBytes(StandardCharsets.UTF_8));
                zos.closeEntry();
            }
        }
    }

    private record ZipEntrySpec(String name, String content) {}
}
