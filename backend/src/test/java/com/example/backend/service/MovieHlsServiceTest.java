package com.example.backend.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import com.example.backend.config.MediaProperties;
import com.example.backend.dto.MovieStreamInfoResponse;
import com.example.backend.entity.MovieInfo;
import com.example.backend.exception.InvalidRangeException;
import com.example.backend.exception.ResourceNotFoundException;
import com.example.backend.exception.TranscoderUnavailableException;
import com.example.backend.repository.MovieInfoRepository;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.core.io.Resource;
import org.springframework.test.context.ActiveProfiles;

@ActiveProfiles("test")
@ExtendWith(MockitoExtension.class)
class MovieHlsServiceTest {

    @Mock private MovieInfoRepository movieInfoRepository;

    @TempDir Path tempDir;

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-28T00:00:00Z"), ZoneOffset.UTC);

    @Test
    void mediaPropertiesDerivesFfprobePathFromFfmpegPath() {
        MediaProperties winProps =
                new MediaProperties(
                        List.of(),
                        null,
                        "C:\\app\\ffmpeg\\bin\\ffmpeg.exe",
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
                        null);
        assertThat(winProps.getFfprobePath()).isEqualTo("C:\\app\\ffmpeg\\bin\\ffprobe.exe");

        MediaProperties unixProps =
                new MediaProperties(
                        List.of(),
                        null,
                        "/usr/bin/ffmpeg",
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
                        null);
        assertThat(unixProps.getFfprobePath()).isEqualTo("/usr/bin/ffprobe");

        MediaProperties customProps =
                new MediaProperties(
                        List.of(),
                        null,
                        "/opt/custom-encoder",
                        "/opt/custom-probe",
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null);
        assertThat(customProps.getFfprobePath()).isEqualTo("/opt/custom-probe");
    }

    @Test
    void parseProbeJsonAndDecideModeForMp4CoversAllCompatibilityBranches() {
        MediaProperties props = defaultProps("/nonexistent/ffmpeg", "/nonexistent/ffprobe");
        MovieStreamService streamService = new MovieStreamService(movieInfoRepository, props);
        MovieHlsService hlsService =
                new MovieHlsService(movieInfoRepository, streamService, props, FIXED_CLOCK);

        assertThat(hlsService.parseProbeJson(null)).isNull();
        assertThat(hlsService.parseProbeJson("{not-json")).isNull();
        assertThat(hlsService.parseProbeJson("{\"other\":1}")).isNull();

        MovieHlsService.ProbeInfo aacStereo =
                hlsService.parseProbeJson(
                        "{\"streams\":[{\"codec_type\":\"video\",\"codec_name\":\"h264\",\"pix_fmt\":\"yuv420p\"},"
                            + "{\"codec_type\":\"audio\",\"codec_name\":\"aac\",\"channels\":2}]}");
        assertThat(hlsService.decideModeForMp4(1L, aacStereo).mode()).isEqualTo("direct");

        MovieHlsService.ProbeInfo mp3Audio =
                hlsService.parseProbeJson(
                        "{\"streams\":[{\"codec_type\":\"video\",\"codec_name\":\"h264\",\"pix_fmt\":\"yuv420p\"},"
                            + "{\"codec_type\":\"audio\",\"codec_name\":\"mp3\",\"channels\":2}]}");
        MovieStreamInfoResponse audioOnly = hlsService.decideModeForMp4(2L, mp3Audio);
        assertThat(audioOnly.mode()).isEqualTo("hls-audio-only");
        assertThat(audioOnly.audioCodec()).isEqualTo("mp3");

        MovieHlsService.ProbeInfo surroundAac =
                hlsService.parseProbeJson(
                        "{\"streams\":[{\"codec_type\":\"video\",\"codec_name\":\"h264\",\"pix_fmt\":\"yuv420p\"},"
                            + "{\"codec_type\":\"audio\",\"codec_name\":\"aac\",\"channels\":6}]}");
        assertThat(hlsService.decideModeForMp4(3L, surroundAac).mode()).isEqualTo("hls-audio-only");

        MovieHlsService.ProbeInfo mpeg4Video =
                hlsService.parseProbeJson(
                        "{\"streams\":[{\"codec_type\":\"video\",\"codec_name\":\"mpeg4\",\"pix_fmt\":\"yuv420p\"},"
                            + "{\"codec_type\":\"audio\",\"codec_name\":\"aac\",\"channels\":2}]}");
        assertThat(hlsService.decideModeForMp4(4L, mpeg4Video).mode()).isEqualTo("hls-transcode");

        MovieHlsService.ProbeInfo tenBitVideo =
                new MovieHlsService.ProbeInfo("h264", "yuv420p10le", "aac", 2);
        assertThat(hlsService.decideModeForMp4(5L, tenBitVideo).mode()).isEqualTo("hls-transcode");

        assertThat(hlsService.decideModeForMp4(6L, null).mode()).isEqualTo("direct");
    }

    @Test
    void inspectStreamInfoHandlesMp4FallbackWmvUnsupportedAndMissing() throws Exception {
        Path mp4 = tempDir.resolve("video.mp4");
        Path wmv = tempDir.resolve("video.wmv");
        Files.writeString(mp4, "mp4");
        Files.writeString(wmv, "wmv");

        MediaProperties props = defaultProps("/nonexistent/ffmpeg", "/nonexistent/ffprobe");
        MovieStreamService streamService = new MovieStreamService(movieInfoRepository, props);
        MovieHlsService hlsService =
                new MovieHlsService(movieInfoRepository, streamService, props, FIXED_CLOCK);

        when(movieInfoRepository.findById(1L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo(
                                        "u1",
                                        "MP4",
                                        "\\\\192.168.1.50\\Vol2\\video.mp4",
                                        LocalDate.now(),
                                        0,
                                        0,
                                        60)));
        assertThat(hlsService.inspectStreamInfo(1L).mode()).isEqualTo("direct");

        when(movieInfoRepository.findById(2L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo(
                                        "u2",
                                        "WMV",
                                        "\\\\192.168.1.50\\Vol2\\video.wmv",
                                        LocalDate.now(),
                                        0,
                                        0,
                                        60)));
        assertThat(hlsService.inspectStreamInfo(2L).mode()).isEqualTo("hls-transcode");

        when(movieInfoRepository.findById(3L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo(
                                        "u3",
                                        "TXT",
                                        "\\\\192.168.1.50\\Vol2\\readme.txt",
                                        LocalDate.now(),
                                        0,
                                        0,
                                        0)));
        assertThat(hlsService.inspectStreamInfo(3L).mode()).isEqualTo("unsupported");

        when(movieInfoRepository.findById(99L)).thenReturn(Optional.empty());
        assertThatThrownBy(() -> hlsService.inspectStreamInfo(99L))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void buildHlsCommandBuildsAudioCopyAndFullTranscodeCommands() {
        MediaProperties props = defaultProps("/usr/bin/ffmpeg", "/usr/bin/ffprobe");
        MovieStreamService streamService = new MovieStreamService(movieInfoRepository, props);
        MovieHlsService hlsService =
                new MovieHlsService(movieInfoRepository, streamService, props, FIXED_CLOCK);

        Path input = tempDir.resolve("movie.mp4");
        Path outDir = tempDir.resolve("out");

        List<String> audioCmd =
                hlsService.buildHlsCommand(input, outDir, MovieHlsService.HlsMode.AUDIO, 0L);
        assertThat(audioCmd)
                .containsSubsequence("-c:v", "copy")
                .containsSubsequence("-c:a", "aac")
                .containsSubsequence("-af", "aresample=async=1:first_pts=0")
                .containsSubsequence("-hls_flags", "independent_segments+temp_file")
                .doesNotContain("-ss");

        List<String> fullCmd =
                hlsService.buildHlsCommand(input, outDir, MovieHlsService.HlsMode.FULL, 120L);
        assertThat(fullCmd)
                .containsSubsequence("-noaccurate_seek", "-ss", "120", "-i", input.toString())
                .containsSubsequence("-c:v", "libx264")
                .contains("-force_key_frames");

        assertThatThrownBy(() -> hlsService.parseMode("invalid"))
                .isInstanceOf(InvalidRangeException.class);
    }

    @Test
    void hlsPlaylistAndSegmentLifecycleWorksWithFakeFfmpegAndCleansUp() throws Exception {
        Path wmv = tempDir.resolve("clip.wmv");
        Files.writeString(wmv, "dummy-wmv");

        Path fakeFfmpeg = tempDir.resolve("fake-ffmpeg.sh");
        Files.writeString(
                fakeFfmpeg,
                "#!/bin/sh\n"
                        + "for last; do :; done\n"
                        + "dir=$(dirname \"$last\")\n"
                        + "printf 'ts-segment-data' > \"$dir/seg_00000.ts\"\n"
                        + "printf '#EXTM3U\\n"
                        + "#EXT-X-VERSION:3\\n"
                        + "#EXTINF:4.0,\\n"
                        + "seg_00000.ts\\n"
                        + "#EXT-X-ENDLIST\\n"
                        + "' > \"$last\"\n",
                StandardCharsets.UTF_8);
        Files.setPosixFilePermissions(
                fakeFfmpeg,
                Set.of(
                        PosixFilePermission.OWNER_READ,
                        PosixFilePermission.OWNER_WRITE,
                        PosixFilePermission.OWNER_EXECUTE));

        Path cacheDir = tempDir.resolve("hls-cache");
        MediaProperties props =
                new MediaProperties(
                        List.of(
                                new MediaProperties.PathMapping(
                                        "\\\\192.168.1.50\\Vol2", tempDir.toString())),
                        1024L,
                        fakeFfmpeg.toString(),
                        null,
                        "ultrafast",
                        23,
                        cacheDir.toString(),
                        4,
                        30,
                        null,
                        null,
                        null,
                        null,
                        null);
        MovieStreamService streamService = new MovieStreamService(movieInfoRepository, props);
        MovieHlsService hlsService =
                new MovieHlsService(movieInfoRepository, streamService, props, FIXED_CLOCK);

        when(movieInfoRepository.findById(50L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo(
                                        "u50",
                                        "Clip",
                                        "\\\\192.168.1.50\\Vol2\\clip.wmv",
                                        LocalDate.now(),
                                        0,
                                        0,
                                        120)));

        String playlist = hlsService.getPlaylist(50L, "full", 0L);
        assertThat(playlist).contains("#EXTINF:4.0,", "seg_00000.ts");

        // Reuses existing session
        String playlistAgain = hlsService.getPlaylist(50L, "full", 0L);
        assertThat(playlistAgain).isEqualTo(playlist);

        // Fetches segment cleanly
        Resource segment = hlsService.getSegment(50L, "full", 0L, "seg_00000.ts");
        assertThat(segment.getContentAsString(StandardCharsets.UTF_8)).isEqualTo("ts-segment-data");

        // Rejects invalid segment names and missing segments
        assertThatThrownBy(() -> hlsService.getSegment(50L, "full", 0L, "../secret.ts"))
                .isInstanceOf(ResourceNotFoundException.class);
        assertThatThrownBy(() -> hlsService.getSegment(50L, "full", 0L, "seg_99999.ts"))
                .isInstanceOf(ResourceNotFoundException.class);

        // Starting another offset evicts old session for same movie
        String seekedPlaylist = hlsService.getPlaylist(50L, "full", 30L);
        assertThat(seekedPlaylist).contains("seg_00000.ts");
        assertThatThrownBy(() -> hlsService.getSegment(50L, "full", 0L, "seg_00000.ts"))
                .isInstanceOf(ResourceNotFoundException.class);

        hlsService.cleanupExpiredSessions();
        hlsService.shutdownAllSessions();
        assertThatThrownBy(() -> hlsService.getSegment(50L, "full", 30L, "seg_00000.ts"))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    void getPlaylistThrows503WhenFfmpegBinaryMissing() throws Exception {
        Path wmv = tempDir.resolve("clip2.wmv");
        Files.writeString(wmv, "dummy");
        MediaProperties props = defaultProps("/nonexistent/missing-ffmpeg", null);
        MovieStreamService streamService = new MovieStreamService(movieInfoRepository, props);
        MovieHlsService hlsService =
                new MovieHlsService(movieInfoRepository, streamService, props, FIXED_CLOCK);

        when(movieInfoRepository.findById(60L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo(
                                        "u60",
                                        "Clip2",
                                        "\\\\192.168.1.50\\Vol2\\clip2.wmv",
                                        LocalDate.now(),
                                        0,
                                        0,
                                        60)));

        assertThatThrownBy(() -> hlsService.getPlaylist(60L, "audio", 0L))
                .isInstanceOf(TranscoderUnavailableException.class);
    }

    @Test
    void getPlaylistWaitsForTwoEventSegmentsAndEvictsFailedSession() throws Exception {
        Path wmv = tempDir.resolve("event.wmv");
        Files.writeString(wmv, "dummy");
        when(movieInfoRepository.findById(70L))
                .thenReturn(
                        Optional.of(
                                new MovieInfo(
                                        "u70",
                                        "EventClip",
                                        "\\\\192.168.1.50\\Vol2\\event.wmv",
                                        LocalDate.now(),
                                        0,
                                        0,
                                        120)));

        // 1. Failing ffmpeg exits immediately -> throws 404 and evicts dead session
        Path failingFfmpeg = tempDir.resolve("fail-ffmpeg.sh");
        Files.writeString(failingFfmpeg, "#!/bin/sh\nexit 1\n", StandardCharsets.UTF_8);
        Files.setPosixFilePermissions(
                failingFfmpeg,
                Set.of(
                        PosixFilePermission.OWNER_READ,
                        PosixFilePermission.OWNER_WRITE,
                        PosixFilePermission.OWNER_EXECUTE));
        MediaProperties failProps = defaultProps(failingFfmpeg.toString(), null);
        MovieHlsService failSvc =
                new MovieHlsService(
                        movieInfoRepository,
                        new MovieStreamService(movieInfoRepository, failProps),
                        failProps,
                        FIXED_CLOCK);
        assertThatThrownBy(() -> failSvc.getPlaylist(70L, "full", 10L))
                .isInstanceOf(ResourceNotFoundException.class);

        // 2. EVENT playlist with 2 segments (no ENDLIST) returns cleanly
        Path twoSegFfmpeg = tempDir.resolve("two-seg-ffmpeg.sh");
        Files.writeString(
                twoSegFfmpeg,
                "#!/bin/sh\n"
                        + "for last; do :; done\n"
                        + "printf '#EXTM3U\\n"
                        + "#EXTINF:4.0,\\n"
                        + "seg_00000.ts\\n"
                        + "' > \"$last\"\n"
                        + "sleep 0.2\n"
                        + "printf '#EXTM3U\\n"
                        + "#EXTINF:4.0,\\n"
                        + "seg_00000.ts\\n"
                        + "#EXTINF:4.0,\\n"
                        + "seg_00001.ts\\n"
                        + "' > \"$last\"\n",
                StandardCharsets.UTF_8);
        Files.setPosixFilePermissions(
                twoSegFfmpeg,
                Set.of(
                        PosixFilePermission.OWNER_READ,
                        PosixFilePermission.OWNER_WRITE,
                        PosixFilePermission.OWNER_EXECUTE));
        MediaProperties okProps = defaultProps(twoSegFfmpeg.toString(), null);
        MovieHlsService okSvc =
                new MovieHlsService(
                        movieInfoRepository,
                        new MovieStreamService(movieInfoRepository, okProps),
                        okProps,
                        FIXED_CLOCK);
        String playlist = okSvc.getPlaylist(70L, "full", 10L);
        assertThat(playlist).contains("seg_00000.ts", "seg_00001.ts");
        okSvc.shutdownAllSessions();
    }

    private MediaProperties defaultProps(String ffmpegPath, String ffprobePath) {
        return new MediaProperties(
                List.of(
                        new MediaProperties.PathMapping(
                                "\\\\192.168.1.50\\Vol2", tempDir.toString())),
                1024L,
                ffmpegPath,
                ffprobePath,
                "ultrafast",
                23,
                tempDir.resolve("hls-cache").toString(),
                4,
                30,
                null,
                null,
                null,
                null,
                null);
    }
}
