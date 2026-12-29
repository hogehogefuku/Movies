package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.AdminJobResponse;
import com.example.backend.dto.DuplicateScanRequest;
import com.example.backend.dto.DuplicateScanResultResponse;
import com.example.backend.dto.DuplicateTrashRequest;
import com.example.backend.dto.DuplicateTrashResponse;
import com.example.backend.entity.MovieInfo;
import com.example.backend.entity.MovieStats;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.repository.MovieInfoRepository;
import com.example.backend.repository.MovieStatsRepository;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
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

@ActiveProfiles("test")
@ExtendWith(MockitoExtension.class)
class AdminDuplicateMovieServiceTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-29T07:00:00Z"), ZoneOffset.UTC);

    @Mock private MovieInfoRepository movieInfoRepository;
    @Mock private MovieStatsRepository movieStatsRepository;
    @Mock private ThumbnailFailureService thumbnailFailureService;

    @TempDir Path tempDir;

    private AdminJobService adminJobService;

    @BeforeEach
    void setUp() {
        adminJobService = new AdminJobService(FIXED_CLOCK);
    }

    @AfterEach
    void tearDown() {
        adminJobService.shutdown();
    }

    @Test
    void productCodeNormalizationAndDHashBehaveAccurately() {
        assertThat(AdminDuplicateMovieService.extractProductCode("【モザイク破壊】BKD-213 母子.mp4"))
                .isEqualTo("BKD-213");
        assertThat(AdminDuplicateMovieService.extractProductCode("TOEN-24 test.wmv"))
                .isEqualTo("TOEN-24");
        assertThat(AdminDuplicateMovieService.extractProductCode("FC2 PPV 1234567 title.mp4"))
                .isEqualTo("FC2-PPV-1234567");
        assertThat(AdminDuplicateMovieService.extractProductCode("HD-1080 sample.mp4")).isNull();
        assertThat(AdminDuplicateMovieService.extractProductCode("  ")).isNull();

        assertThat(AdminDuplicateMovieService.normalizeTitleForMatch("【HD】LongTitleSample.mp4"))
                .isEqualTo("longtitlesample");
        assertThat(AdminDuplicateMovieService.normalizeTitleForMatch("short.mp4")).isNull();

        BufferedImage patternA = createPatternImage(1, 0);
        BufferedImage patternASlightNoise = createPatternImage(1, 6);
        BufferedImage patternB = createPatternImage(2, 0);
        BufferedImage solidBlack = new BufferedImage(120, 120, BufferedImage.TYPE_INT_RGB);

        long[] hashA = AdminDuplicateMovieService.computeDHashFromImage(patternA);
        long[] hashANoise = AdminDuplicateMovieService.computeDHashFromImage(patternASlightNoise);
        long[] hashB = AdminDuplicateMovieService.computeDHashFromImage(patternB);
        long[] hashBlack = AdminDuplicateMovieService.computeDHashFromImage(solidBlack);

        assertThat(hashA).isNotNull();
        assertThat(hashBlack).isNull();
        assertThat(AdminDuplicateMovieService.computeSimilarityPercent(hashA, hashA))
                .isEqualTo(100);
        assertThat(AdminDuplicateMovieService.computeSimilarityPercent(hashA, hashANoise))
                .isGreaterThanOrEqualTo(90);
        assertThat(AdminDuplicateMovieService.computeSimilarityPercent(hashA, hashB))
                .isLessThan(75);
    }

    @Test
    void scansDuplicatesAcrossAllFourModesAndRespectsMosaicExclusion() throws Exception {
        Path vol2 = tempDir.resolve("Vol2");
        Path thumbsDir = tempDir.resolve("Thumbs");
        Files.createDirectories(vol2);
        Files.createDirectories(thumbsDir);
        Files.writeString(vol2.resolve("a.mp4"), "1234567890");

        MovieInfo m1 =
                movie("uid-1", "BKD-213 Original.mp4", "\\\\192.168.1.50\\Vol2\\a.mp4", 3600);
        MovieInfo m2 =
                movie(
                        "uid-2",
                        "【モザイク破壊】BKD-213.wmv",
                        "\\\\192.168.1.50\\Vol2\\モザイク破壊\\b.wmv",
                        3602);
        MovieInfo m3 =
                movie("uid-3", "DifferentNameSameThumb.mp4", "\\\\192.168.1.50\\Vol2\\c.mp4", 4200);
        MovieInfo m4 =
                movie("uid-4", "UnrelatedSameDuration.mp4", "\\\\192.168.1.50\\Vol2\\d.mp4", 3600);

        writeJpeg(thumbsDir.resolve("uid-1.jpg"), createPatternImage(1, 0));
        writeJpeg(thumbsDir.resolve("uid-2.jpg"), createPatternImage(1, 3));
        writeJpeg(thumbsDir.resolve("uid-3.jpg"), createPatternImage(1, 2));
        writeJpeg(thumbsDir.resolve("uid-4.jpg"), createPatternImage(2, 0));

        when(movieInfoRepository.findAll()).thenReturn(List.of(m1, m2, m3, m4));
        when(movieStatsRepository.findAll())
                .thenReturn(List.of(new MovieStats("uid-1", 25, 5, "fav")));

        AdminDuplicateMovieService service = createService(thumbsDir);
        assertThat(service.getLatestResult().groups()).isEmpty();

        // 1. code-title mode finds BKD-213 pair
        AdminJobResponse codeDone =
                waitUntilFinished(
                        service.startDuplicateScanJob(
                                        new DuplicateScanRequest(
                                                "code-title", null, null, null, false, 50))
                                .jobId());
        assertThat(codeDone.status()).isEqualTo("COMPLETED");
        DuplicateScanResultResponse codeRes = service.getLatestResult();
        assertThat(codeRes.totalGroupCount()).isEqualTo(1);
        assertThat(codeRes.groups().get(0).reasonLabel()).contains("BKD-213");
        assertThat(codeRes.groups().get(0).movies().get(0).accessCount()).isEqualTo(25);
        assertThat(codeRes.groups().get(0).movies().get(0).fileSizeBytes()).isEqualTo(10L);

        // code-title with excludeMosaicPairs=true excludes m1 vs m2
        waitUntilFinished(
                service.startDuplicateScanJob(
                                new DuplicateScanRequest("code-title", null, null, null, true, 50))
                        .jobId());
        assertThat(service.getLatestResult().totalGroupCount()).isZero();

        // 2. duration-only mode groups m1, m2, m4 (3600..3602)
        waitUntilFinished(
                service.startDuplicateScanJob(
                                new DuplicateScanRequest("duration-only", 3, null, 60, false, 50))
                        .jobId());
        assertThat(service.getLatestResult().totalGroupCount()).isEqualTo(1);
        assertThat(service.getLatestResult().groups().get(0).movies()).hasSize(3);

        // 3. duration-thumbnail mode groups ONLY m1 & m2 (rejects m4 with different thumbnail!)
        waitUntilFinished(
                service.startDuplicateScanJob(
                                new DuplicateScanRequest(
                                        "duration-thumbnail", 3, 85, 60, false, 50))
                        .jobId());
        DuplicateScanResultResponse dtRes = service.getLatestResult();
        assertThat(dtRes.totalGroupCount()).isEqualTo(1);
        assertThat(dtRes.groups().get(0).movies())
                .extracting(DuplicateScanResultResponse.DuplicateMovieItem::uid)
                .containsExactlyInAnyOrder("uid-1", "uid-2");

        // 4. thumbnail-all mode groups m1, m2, AND m3 (different duration 4200s!) and reuses cache
        waitUntilFinished(
                service.startDuplicateScanJob(
                                new DuplicateScanRequest("thumbnail-all", null, 88, 0, false, 50))
                        .jobId());
        DuplicateScanResultResponse allRes = service.getLatestResult();
        assertThat(allRes.totalGroupCount()).isEqualTo(1);
        assertThat(allRes.groups().get(0).movies())
                .extracting(DuplicateScanResultResponse.DuplicateMovieItem::uid)
                .containsExactlyInAnyOrder("uid-1", "uid-2", "uid-3");

        // 5. Missing thumbsDir fails image mode cleanly
        AdminDuplicateMovieService noThumbSvc = createService(tempDir.resolve("MissingThumbs"));
        AdminJobResponse failed =
                waitUntilFinished(
                        noThumbSvc
                                .startDuplicateScanJob(
                                        new DuplicateScanRequest(
                                                "thumbnail-all", null, 90, 0, false, 50))
                                .jobId());
        assertThat(failed.status()).isEqualTo("FAILED");
    }

    @Test
    void trashDuplicateMovieMovesToTrashMergesStatsAndDeletesDbAndThumb() throws Exception {
        Path vol2 = tempDir.resolve("Vol2");
        Path subDir = vol2.resolve("Sub");
        Path thumbsDir = tempDir.resolve("Thumbs");
        Files.createDirectories(subDir);
        Files.createDirectories(thumbsDir);

        Path targetFile = subDir.resolve("dup.wmv");
        Files.writeString(targetFile, "old-wmv");
        Path thumbFile = thumbsDir.resolve("uid-del.jpg");
        Files.writeString(thumbFile, "thumb");

        MovieInfo delMovie =
                movie("uid-del", "dup.wmv", "\\\\192.168.1.50\\Vol2\\Sub\\dup.wmv", 3600);
        MovieInfo keepMovie =
                movie("uid-keep", "dup.mp4", "\\\\192.168.1.50\\Vol2\\Sub\\dup.mp4", 3600);
        MovieStats delStats = new MovieStats("uid-del", 12, 5, "tagA,tagB");
        MovieStats keepStats = new MovieStats("uid-keep", 3, 2, "tagB,tagC");

        when(movieInfoRepository.findById(10L)).thenReturn(Optional.of(delMovie));
        when(movieInfoRepository.findById(20L)).thenReturn(Optional.of(keepMovie));
        when(movieStatsRepository.findById("uid-del")).thenReturn(Optional.of(delStats));
        when(movieStatsRepository.findById("uid-keep")).thenReturn(Optional.of(keepStats));
        when(movieStatsRepository.save(any(MovieStats.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        AdminDuplicateMovieService service = createService(thumbsDir);

        // Self merge rejected
        assertThatThrownBy(() -> service.trashDuplicateMovie(new DuplicateTrashRequest(10L, 10L)))
                .isInstanceOf(InvalidRangeException.class);

        // Missing target rejected
        when(movieInfoRepository.findById(999L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.trashDuplicateMovie(new DuplicateTrashRequest(999L, null)))
                .isInstanceOf(ResourceNotFoundException.class);

        DuplicateTrashResponse res =
                service.trashDuplicateMovie(new DuplicateTrashRequest(10L, 20L));
        assertThat(res.fileAction()).isEqualTo("MOVED_TO_TRASH");
        assertThat(res.thumbnailDeleted()).isTrue();
        assertThat(res.statsMerged()).isTrue();
        assertThat(res.mergedIntoMovieId()).isEqualTo(20L);
        assertThat(Files.exists(targetFile)).isFalse();
        assertThat(Files.isRegularFile(vol2.resolve("_TRASH").resolve("dup.wmv"))).isTrue();
        assertThat(Files.exists(thumbFile)).isFalse();

        ArgumentCaptor<MovieStats> statsCaptor = ArgumentCaptor.forClass(MovieStats.class);
        verify(movieStatsRepository).save(statsCaptor.capture());
        assertThat(statsCaptor.getValue().getAccessCount()).isEqualTo(15);
        assertThat(statsCaptor.getValue().getFavoriteLevel()).isEqualTo(5);
        assertThat(statsCaptor.getValue().getKeywords()).isEqualTo("tagB,tagC,tagA");
        verify(movieStatsRepository).deleteById("uid-del");
        verify(movieInfoRepository).delete(delMovie);

        assertThat(AdminDuplicateMovieService.mergeKeywords(null, "a, b")).isEqualTo("a,b");
        assertThat(AdminDuplicateMovieService.mergeKeywords("", "  ")).isNull();
    }

    private MovieInfo movie(String uid, String title, String path, int duration) {
        return new MovieInfo(uid, title, path, LocalDate.of(2026, 12, 29), 0, 0, duration);
    }

    private BufferedImage createPatternImage(int seed, int brightnessOffset) {
        BufferedImage img = new BufferedImage(170, 160, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        for (int y = 0; y < 16; y++) {
            for (int x = 0; x < 17; x++) {
                int v;
                if (seed == 1) {
                    v = ((x * 29 + y * 13 + (x ^ y) * 19) % 220) + 15;
                } else {
                    v = (((16 - x) * 37 + (15 - y) * 23) % 220) + 15;
                }
                int clamped = Math.max(0, Math.min(255, v + brightnessOffset));
                g.setColor(new Color(clamped, clamped, clamped));
                g.fillRect(x * 10, y * 10, 10, 10);
            }
        }
        g.dispose();
        return img;
    }

    private void writeJpeg(Path path, BufferedImage img) throws IOException {
        ImageIO.write(img, "jpg", path.toFile());
    }

    private AdminDuplicateMovieService createService(Path thumbsDir) {
        MediaProperties props =
                new MediaProperties(
                        List.of(
                                new MediaProperties.PathMapping(
                                        "\\\\192.168.1.50\\Vol2",
                                        tempDir.resolve("Vol2").toString())),
                        1024L,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        thumbsDir.toString(),
                        List.of("//192.168.1.50/Vol2"));
        MovieStreamService streamService = new MovieStreamService(movieInfoRepository, props);
        return new AdminDuplicateMovieService(
                adminJobService,
                movieInfoRepository,
                movieStatsRepository,
                streamService,
                thumbnailFailureService,
                props,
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
}
