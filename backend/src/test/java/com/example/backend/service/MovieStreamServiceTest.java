package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import com.example.backend.config.MediaProperties;
import com.example.backend.entity.MovieInfo;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.exception.UnsupportedMediaFormatException;
import com.example.backend.repository.MovieInfoRepository;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.test.context.ActiveProfiles;

@ActiveProfiles("test")
@ExtendWith(MockitoExtension.class)
class MovieStreamServiceTest {

    @Mock private MovieInfoRepository movieInfoRepository;

    @TempDir Path tempDir;

    @Test
    void prepareStreamResolvesUncPathAndReturnsRequestedRange() throws Exception {
        Path videoFile = tempDir.resolve("sub").resolve("demo.mp4");
        Files.createDirectories(videoFile.getParent());
        Files.write(videoFile, "0123456789ABCDEF".getBytes(StandardCharsets.UTF_8));

        MediaProperties props =
                new MediaProperties(
                        List.of(
                                new MediaProperties.PathMapping(
                                        "\\\\192.168.1.50\\Vol2", tempDir.toString())),
                        8L);
        MovieStreamService service = new MovieStreamService(movieInfoRepository, props);
        MovieInfo movie =
                new MovieInfo(
                        "u1",
                        "Demo",
                        "\\\\192.168.1.50\\Vol2\\sub\\demo.mp4",
                        LocalDate.of(2026, 12, 27),
                        0,
                        0,
                        100);
        when(movieInfoRepository.findById(1L)).thenReturn(Optional.of(movie));

        HttpHeaders rangeHeaders = new HttpHeaders();
        rangeHeaders.add(HttpHeaders.RANGE, "bytes=2-5");
        MovieStreamService.StreamResult ranged = service.prepareStream(1L, rangeHeaders);

        assertThat(ranged.contentType().toString()).isEqualTo("video/mp4");
        assertThat(ranged.region().getPosition()).isEqualTo(2L);
        assertThat(ranged.region().getCount()).isEqualTo(4L);

        MovieStreamService.StreamResult noRange = service.prepareStream(1L, new HttpHeaders());
        assertThat(noRange.region().getPosition()).isZero();
        assertThat(noRange.region().getCount()).isEqualTo(8L);
    }

    @Test
    void prepareStreamSupportsM4vAndEmptyFile() throws Exception {
        Path emptyFile = tempDir.resolve("empty.m4v");
        Files.write(emptyFile, new byte[0]);
        MediaProperties props =
                new MediaProperties(
                        List.of(
                                new MediaProperties.PathMapping("", ""),
                                new MediaProperties.PathMapping(
                                        "\\\\192.168.1.50\\Vol1\\", tempDir.toString())),
                        null);
        MovieStreamService service = new MovieStreamService(movieInfoRepository, props);
        MovieInfo movie =
                new MovieInfo(
                        "u2",
                        "Empty",
                        "\\\\192.168.1.50\\vol1\\empty.m4v",
                        LocalDate.of(2026, 12, 27),
                        0,
                        0,
                        0);
        when(movieInfoRepository.findById(2L)).thenReturn(Optional.of(movie));

        MovieStreamService.StreamResult result = service.prepareStream(2L, null);
        assertThat(result.region().getCount()).isZero();
    }

    @Test
    void prepareStreamRejectsUnsupportedExtensionWith415() {
        MediaProperties props = new MediaProperties(List.of(), 1024L);
        MovieStreamService service = new MovieStreamService(movieInfoRepository, props);
        MovieInfo wmv =
                new MovieInfo(
                        "u3",
                        "Old WMV",
                        "\\\\192.168.1.50\\Vol2\\clip.wmv",
                        LocalDate.of(2026, 12, 27),
                        0,
                        0,
                        10);
        when(movieInfoRepository.findById(3L)).thenReturn(Optional.of(wmv));

        assertThatThrownBy(() -> service.prepareStream(3L, new HttpHeaders()))
                .isInstanceOf(UnsupportedMediaFormatException.class);
    }

    @Test
    void prepareStreamThrowsNotFoundForMissingMovieBlankPathTraversalOrMissingFile() {
        MediaProperties props =
                new MediaProperties(
                        List.of(
                                new MediaProperties.PathMapping(
                                        "\\\\192.168.1.50\\Vol2", tempDir.toString())),
                        1024L);
        MovieStreamService service = new MovieStreamService(movieInfoRepository, props);

        when(movieInfoRepository.findById(99L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> service.prepareStream(99L, new HttpHeaders()))
                .isInstanceOf(ResourceNotFoundException.class);

        when(movieInfoRepository.findById(10L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo("u10", "NoPath", "   ", LocalDate.now(), 0, 0, 0)));
        assertThatThrownBy(() -> service.prepareStream(10L, new HttpHeaders()))
                .isInstanceOf(ResourceNotFoundException.class);

        when(movieInfoRepository.findById(11L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo(
                                        "u11",
                                        "Traversal",
                                        "\\\\192.168.1.50\\Vol2\\..\\secret.mp4",
                                        LocalDate.now(),
                                        0,
                                        0,
                                        0)));
        assertThatThrownBy(() -> service.prepareStream(11L, new HttpHeaders()))
                .isInstanceOf(ResourceNotFoundException.class);

        when(movieInfoRepository.findById(12L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo(
                                        "u12",
                                        "Unmapped",
                                        "\\\\192.168.1.99\\Other\\clip.mp4",
                                        LocalDate.now(),
                                        0,
                                        0,
                                        0)));
        assertThatThrownBy(() -> service.prepareStream(12L, new HttpHeaders()))
                .isInstanceOf(ResourceNotFoundException.class);

        when(movieInfoRepository.findById(13L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo(
                                        "u13",
                                        "MissingFile",
                                        "\\\\192.168.1.50\\Vol2\\not-found.mp4",
                                        LocalDate.now(),
                                        0,
                                        0,
                                        0)));
        assertThatThrownBy(() -> service.prepareStream(13L, new HttpHeaders()))
                .isInstanceOf(ResourceNotFoundException.class);
    }
}
