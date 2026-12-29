package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.PictureBrowseResponse;
import com.example.backend.dto.PicturePagesResponse;
import com.example.backend.dto.PictureResponse;
import com.example.backend.dto.PictureStatsRequest;
import com.example.backend.entity.PictureInfo;
import com.example.backend.entity.PictureStats;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.exception.UnsupportedMediaFormatException;
import com.example.backend.repository.MovieInfoRepository;
import com.example.backend.repository.PictureInfoRepository;
import com.example.backend.repository.PictureStatsRepository;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;

@ActiveProfiles("test")
@ExtendWith(MockitoExtension.class)
class PictureServiceTest {

    @Mock private MovieInfoRepository movieInfoRepository;
    @Mock private PictureInfoRepository pictureInfoRepository;
    @Mock private PictureStatsRepository pictureStatsRepository;

    @TempDir Path tempDir;

    @Test
    void browseListsFoldersWithCoverPreviewNestedCoverAndNaturalSort() throws Exception {
        Path picsRoot = tempDir.resolve("Pictures");
        Path album1 = picsRoot.resolve("Album1");
        Path nestedParent = picsRoot.resolve("Nested");
        Path nestedChild = nestedParent.resolve("SubAlbum");
        Files.createDirectories(album1);
        Files.createDirectories(nestedChild);
        Files.createDirectories(picsRoot.resolve("@eaDir"));

        Files.write(album1.resolve("10.jpg"), new byte[] {1, 2, 3});
        Files.write(album1.resolve("2.jpg"), new byte[] {1, 2, 3});
        Files.write(album1.resolve("Thumbs.db"), new byte[] {4, 5});
        Files.write(nestedChild.resolve("cover.png"), new byte[] {6, 7, 8});
        Files.write(picsRoot.resolve("top.webp"), new byte[] {9, 10});
        Files.writeString(picsRoot.resolve("notes.txt"), "ignored");

        PictureService service = createService("\\\\192.168.1.50\\Vol1\\Pictures");

        PictureBrowseResponse rootRes = service.browse("");
        assertThat(rootRes.currentPath()).isEmpty();
        assertThat(rootRes.breadcrumbs()).hasSize(1);
        assertThat(rootRes.folders()).hasSize(2);
        assertThat(rootRes.folders().get(0).name()).isEqualTo("Album1");
        assertThat(rootRes.folders().get(0).imageCount()).isEqualTo(2);
        assertThat(rootRes.folders().get(0).coverImagePath()).isEqualTo("Album1/2.jpg");
        assertThat(rootRes.folders().get(1).name()).isEqualTo("Nested");
        assertThat(rootRes.folders().get(1).subfolderCount()).isEqualTo(1);
        assertThat(rootRes.folders().get(1).coverImagePath())
                .isEqualTo("Nested/SubAlbum/cover.png");
        assertThat(rootRes.images()).hasSize(1);
        assertThat(rootRes.images().get(0).name()).isEqualTo("top.webp");

        PictureBrowseResponse subRes = service.browse("Nested/SubAlbum");
        assertThat(subRes.currentPath()).isEqualTo("Nested/SubAlbum");
        assertThat(subRes.breadcrumbs()).hasSize(3);
        assertThat(subRes.images()).hasSize(1);
    }

    @Test
    void getPagesAppliesStartEndRangeAndIncludeAllMode() throws Exception {
        Path picsRoot = tempDir.resolve("Pictures");
        Path album = picsRoot.resolve("BookA");
        Files.createDirectories(album);
        Files.write(album.resolve("1.jpg"), new byte[] {1});
        Files.write(album.resolve("2.jpg"), new byte[] {2});
        Files.write(album.resolve("3.jpg"), new byte[] {3});
        Files.write(album.resolve("10.jpg"), new byte[] {4});

        PictureInfo info =
                new PictureInfo(
                        "uid-book",
                        "BookA",
                        "\\\\192.168.1.50\\Vol1\\Pictures\\BookA",
                        "BookA",
                        "BookA/1.jpg",
                        4,
                        LocalDate.of(2026, 12, 28));
        PictureStats stats = new PictureStats("uid-book", "Author X", 5, 4, "tag1", 2, 3);
        when(pictureInfoRepository.findById(1L)).thenReturn(Optional.of(info));
        when(pictureStatsRepository.findById("uid-book")).thenReturn(Optional.of(stats));

        PictureService service = createService("\\\\192.168.1.50\\Vol1\\Pictures");

        PicturePagesResponse filtered = service.getPages(1L, false);
        assertThat(filtered.totalPages()).isEqualTo(4);
        assertThat(filtered.startPage()).isEqualTo(2);
        assertThat(filtered.endPage()).isEqualTo(3);
        assertThat(filtered.pages())
                .extracting(PicturePagesResponse.PicturePageItem::name)
                .containsExactly("2.jpg", "3.jpg");

        PicturePagesResponse all = service.getPages(1L, true);
        assertThat(all.pages()).hasSize(4);
        assertThat(all.pages().get(0).inRange()).isFalse();
        assertThat(all.pages().get(1).inRange()).isTrue();
        assertThat(all.pages().get(3).name()).isEqualTo("10.jpg");
        assertThat(all.pages().get(3).inRange()).isFalse();
    }

    @Test
    void upsertStatsAndIncrementAccessValidateRangeAndUpdateCover() throws Exception {
        Path picsRoot = tempDir.resolve("Pictures");
        Path album = picsRoot.resolve("BookB");
        Files.createDirectories(album);
        Files.write(album.resolve("01.jpg"), new byte[] {1});
        Files.write(album.resolve("02.jpg"), new byte[] {2});
        Files.write(album.resolve("03.jpg"), new byte[] {3});

        PictureInfo info =
                new PictureInfo(
                        "uid-b",
                        "BookB",
                        "\\\\192.168.1.50\\Vol1\\Pictures\\BookB",
                        "BookB",
                        "BookB/01.jpg",
                        3,
                        LocalDate.of(2026, 12, 28));
        when(pictureInfoRepository.findByUid("uid-b")).thenReturn(Optional.of(info));
        when(pictureStatsRepository.findById("uid-b")).thenReturn(Optional.empty());
        when(pictureStatsRepository.save(any(PictureStats.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(pictureInfoRepository.save(any(PictureInfo.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        PictureService service = createService("\\\\192.168.1.50\\Vol1\\Pictures");

        PictureResponse created =
                service.upsertStats(
                        "uid-b", new PictureStatsRequest("  山田太郎  ", null, 5, " 漫画 ", 2, 3));
        assertThat(created.author()).isEqualTo("山田太郎");
        assertThat(created.favoriteLevel()).isEqualTo(5);
        assertThat(created.keywords()).isEqualTo("漫画");
        assertThat(created.startPage()).isEqualTo(2);
        assertThat(created.endPage()).isEqualTo(3);
        assertThat(created.coverImage()).isEqualTo("BookB/02.jpg");

        // Invalid ranges
        assertThatThrownBy(
                        () ->
                                service.upsertStats(
                                        "uid-b",
                                        new PictureStatsRequest(null, null, 3, null, 3, 2)))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.upsertStats(
                                        "uid-b",
                                        new PictureStatsRequest(null, null, 3, null, 5, null)))
                .isInstanceOf(InvalidRangeException.class);
        assertThatThrownBy(
                        () ->
                                service.upsertStats(
                                        "uid-b",
                                        new PictureStatsRequest(null, null, 3, null, 1, 9)))
                .isInstanceOf(InvalidRangeException.class);

        PictureResponse accessed = service.incrementAccessCount("uid-b");
        assertThat(accessed.accessCount()).isEqualTo(1);
    }

    @Test
    void getImageFileServesRawAndResizedThumbnailAndRejectsInvalidPaths() throws Exception {
        Path picsRoot = tempDir.resolve("Pictures");
        Files.createDirectories(picsRoot);

        Path largePng = picsRoot.resolve("large.png");
        BufferedImage img = new BufferedImage(1000, 700, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        for (int y = 0; y < 700; y += 2) {
            for (int x = 0; x < 1000; x += 2) {
                g.setColor(new Color((x * 13 + y) % 256, (y * 17 + x) % 256, (x ^ y) % 256));
                g.fillRect(x, y, 2, 2);
            }
        }
        g.dispose();
        ImageIO.write(img, "png", largePng.toFile());

        Path smallGif = picsRoot.resolve("small.gif");
        Files.write(smallGif, new byte[] {'G', 'I', 'F', '8', '9', 'a'});
        Path textFile = picsRoot.resolve("memo.txt");
        Files.writeString(textFile, "not an image");

        PictureService service = createService("\\\\192.168.1.50\\Vol1\\Pictures");

        PictureService.PictureFileResult full = service.getImageFile("large.png", false);
        assertThat(full.contentType()).isEqualTo(MediaType.IMAGE_PNG);

        PictureService.PictureFileResult thumb = service.getImageFile("large.png", true);
        assertThat(thumb.contentType()).isEqualTo(MediaType.IMAGE_JPEG);
        BufferedImage decodedThumb =
                ImageIO.read(new ByteArrayInputStream(thumb.resource().getContentAsByteArray()));
        assertThat(decodedThumb.getWidth()).isLessThanOrEqualTo(320);
        assertThat(decodedThumb.getHeight()).isLessThanOrEqualTo(320);

        PictureService.PictureFileResult gif = service.getImageFile("small.gif", true);
        assertThat(gif.contentType()).isEqualTo(MediaType.IMAGE_GIF);

        assertThatThrownBy(() -> service.getImageFile("memo.txt", false))
                .isInstanceOf(UnsupportedMediaFormatException.class);
        assertThatThrownBy(() -> service.getImageFile("", false))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.getImageFile("../secret.jpg", false))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.getImageFile("C:/Windows/win.ini", false))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.getImageFile("missing.jpg", false))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> service.browse("missing-dir"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    private PictureService createService(String picturesRoot) {
        MediaProperties props =
                new MediaProperties(
                        List.of(
                                new MediaProperties.PathMapping(
                                        "\\\\192.168.1.50\\Vol1", tempDir.toString())),
                        1024L,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        picturesRoot,
                        320,
                        null,
                        null,
                        null);
        MovieStreamService streamService = new MovieStreamService(movieInfoRepository, props);
        return new PictureService(
                pictureInfoRepository, pictureStatsRepository, streamService, props);
    }
}
