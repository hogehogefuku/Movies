package com.example.backend.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.example.backend.entity.PictureInfo;
import com.example.backend.repository.MovieInfoRepository;
import com.example.backend.repository.MovieStatsRepository;
import com.example.backend.repository.PictureInfoRepository;
import com.example.backend.repository.PictureStatsRepository;
import com.example.backend.service.ThumbnailFailureService;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers
@ActiveProfiles("test")
class MovieApiIntegrationTest {

    @Container static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:16-alpine");

    @TempDir static Path mediaTempDir;

    @DynamicPropertySource
    static void registerDataSourceProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", postgres::getJdbcUrl);
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.datasource.driver-class-name", () -> "org.postgresql.Driver");
        registry.add("app.media.path-mappings[0].unc-prefix", () -> "\\\\192.168.1.50\\Vol2");
        registry.add("app.media.path-mappings[0].local-dir", () -> mediaTempDir.toString());
        registry.add("app.media.pictures-root", () -> mediaTempDir.resolve("Pictures").toString());
        registry.add(
                "app.media.pictures-work-dir",
                () -> mediaTempDir.resolve("Pictures_WORK").toString());
        registry.add(
                "app.media.thumbnails-dir", () -> mediaTempDir.resolve("Thumbnails").toString());
        registry.add(
                "app.media.search-presets-path",
                () -> mediaTempDir.resolve("search-presets.json").toString());
        registry.add(
                "app.media.ui-theme-path", () -> mediaTempDir.resolve("ui-theme.json").toString());
        registry.add(
                "app.media.vlc-scenarios-path",
                () -> mediaTempDir.resolve("vlc-scenarios.json").toString());
        registry.add("app.media.movie-scan-roots[0]", () -> "\\\\192.168.1.50\\Vol2");
    }

    @Autowired private MockMvc mockMvc;

    @Autowired private MovieInfoRepository movieInfoRepository;

    @Autowired private MovieStatsRepository movieStatsRepository;

    @Autowired private PictureInfoRepository pictureInfoRepository;

    @Autowired private PictureStatsRepository pictureStatsRepository;

    @Autowired private ThumbnailFailureService thumbnailFailureService;

    @Autowired private JsonMapper jsonMapper;

    @BeforeEach
    void cleanUp() {
        movieStatsRepository.deleteAll();
        movieInfoRepository.deleteAll();
    }

    @Test
    void fullCrudStatsAndAccessLifecycleWorksEndToEnd() throws Exception {
        // Create
        MvcResult created =
                mockMvc.perform(
                                post("/api/v1/movies")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(
                                                "{\"uid\":\"uid-e2e-1\",\"title\":\"Alpha"
                                                    + " Movie\",\"path\":\"/v/a.mp4\",\"createdate\":\"2026-10-01\",\"uncensoredFlag\":0,\"mosaicRemovalFlag\":1,\"duration\":1800}"))
                        .andExpect(status().isCreated())
                        .andExpect(header().exists(HttpHeaders.LOCATION))
                        .andExpect(jsonPath("$.uid").value("uid-e2e-1"))
                        .andExpect(jsonPath("$.hasStats").value(false))
                        .andExpect(jsonPath("$.accessCount").value(0))
                        .andReturn();

        long id =
                jsonMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();
        assertThat(id).isPositive();

        // Duplicate uid -> 409 CONFLICT
        mockMvc.perform(
                        post("/api/v1/movies")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"uid\":\"uid-e2e-1\",\"title\":\"Dup\"}"))
                .andExpect(status().isConflict())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("CONFLICT"));

        // Get by id and uid
        mockMvc.perform(get("/api/v1/movies/{id}", id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Alpha Movie"));

        mockMvc.perform(get("/api/v1/movies/uid/{uid}", "uid-e2e-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id));

        // Update movieinfo
        mockMvc.perform(
                        put("/api/v1/movies/{id}", id)
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"title\":\"Alpha"
                                            + " Updated\",\"path\":\"/v/a2.mp4\",\"createdate\":\"2026-10-02\",\"uncensoredFlag\":1,\"mosaicRemovalFlag\":0,\"duration\":2400}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Alpha Updated"))
                .andExpect(jsonPath("$.uncensoredFlag").value(1));

        // Increment access count (creates movie_stats row)
        mockMvc.perform(post("/api/v1/movies/{uid}/access", "uid-e2e-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessCount").value(1))
                .andExpect(jsonPath("$.hasStats").value(true));

        // Upsert stats (updates favoriteLevel & keywords while preserving accessCount)
        mockMvc.perform(
                        put("/api/v1/movies/{uid}/stats", "uid-e2e-1")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"favoriteLevel\":5,\"keywords\":\"scifi,classic\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessCount").value(1))
                .andExpect(jsonPath("$.favoriteLevel").value(5))
                .andExpect(jsonPath("$.keywords").value("scifi,classic"));

        // Increment access count again -> 2
        mockMvc.perform(post("/api/v1/movies/{uid}/access", "uid-e2e-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessCount").value(2));

        // Delete movie removes both movieinfo and movie_stats
        mockMvc.perform(delete("/api/v1/movies/{id}", id)).andExpect(status().isNoContent());

        assertThat(movieStatsRepository.findById("uid-e2e-1")).isEmpty();
        mockMvc.perform(get("/api/v1/movies/{id}", id))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void compositeSearchSupportsAllFiltersLeftJoinAndSorting() throws Exception {
        mockMvc.perform(
                        post("/api/v1/movies")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"uid\":\"m1\",\"title\":\"Space"
                                            + " Odyssey\",\"path\":\"/1\",\"createdate\":\"2026-01-15\",\"uncensoredFlag\":1,\"mosaicRemovalFlag\":0,\"duration\":3600}"))
                .andExpect(status().isCreated());
        mockMvc.perform(
                        put("/api/v1/movies/m1/stats")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"accessCount\":10,\"favoriteLevel\":5,\"keywords\":\"sci-fi,masterpiece\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(
                        post("/api/v1/movies")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"uid\":\"m2\",\"title\":\"Ocean"
                                            + " Documentary\",\"path\":\"/2\",\"createdate\":\"2026-06-20\",\"uncensoredFlag\":0,\"mosaicRemovalFlag\":1,\"duration\":1200}"))
                .andExpect(status().isCreated());
        mockMvc.perform(
                        put("/api/v1/movies/m2/stats")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"accessCount\":3,\"favoriteLevel\":2,\"keywords\":\"nature,space\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(
                        post("/api/v1/movies")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"uid\":\"m3\",\"title\":\"Plain"
                                            + " Clip\",\"path\":\"/3\",\"createdate\":\"2026-12-01\",\"uncensoredFlag\":0,\"mosaicRemovalFlag\":0,\"duration\":600}"))
                .andExpect(status().isCreated());

        // Keyword matches title (m1) and movie_stats.keywords (m2), sorted by favoriteLevel desc
        mockMvc.perform(
                        get("/api/v1/movies")
                                .param("q", "SPACE")
                                .param("sort", "favoriteLevel,desc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(2))
                .andExpect(jsonPath("$.content[0].uid").value("m1"))
                .andExpect(jsonPath("$.content[1].uid").value("m2"));

        // Combined filter hitting only m1
        mockMvc.perform(
                        get("/api/v1/movies")
                                .param("uncensoredFlag", "1")
                                .param("mosaicRemovalFlag", "0")
                                .param("minDuration", "3000")
                                .param("maxDuration", "4000")
                                .param("minFavoriteLevel", "4")
                                .param("maxFavoriteLevel", "5")
                                .param("minAccessCount", "5")
                                .param("createdFrom", "2026-01-01")
                                .param("createdTo", "2026-03-01")
                                .param("hasStats", "true")
                                .param("sort", "accessCount,desc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].uid").value("m1"));

        // hasStats=false hits only m3
        mockMvc.perform(get("/api/v1/movies").param("hasStats", "false").param("sort", "id,asc"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(1))
                .andExpect(jsonPath("$.content[0].uid").value("m3"))
                .andExpect(jsonPath("$.content[0].hasStats").value(false));

        // 0-match query returns empty page cleanly
        mockMvc.perform(get("/api/v1/movies").param("q", "no-such-movie-xyz"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalElements").value(0))
                .andExpect(jsonPath("$.content").isEmpty());

        // /api/v1/movies/all returns all movies in id desc order with LEFT JOIN stats
        mockMvc.perform(get("/api/v1/movies/all"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].uid").value("m3"))
                .andExpect(jsonPath("$[0].hasStats").value(false))
                .andExpect(jsonPath("$[2].uid").value("m1"))
                .andExpect(jsonPath("$[2].hasStats").value(true));
    }

    @Test
    void errorResponsesFollowRfc7807ProblemDetail() throws Exception {
        // Validation error on request body
        mockMvc.perform(
                        post("/api/v1/movies")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"uid\":\"\",\"title\":\"\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        // Stats favoriteLevel > 5 -> 400 VALIDATION_ERROR
        mockMvc.perform(
                        put("/api/v1/movies/u1/stats")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"favoriteLevel\":6}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        // Contradictory range -> 400 INVALID_RANGE
        mockMvc.perform(
                        get("/api/v1/movies")
                                .param("minDuration", "500")
                                .param("maxDuration", "100"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_RANGE"));

        // Invalid sort -> 400 INVALID_SORT
        mockMvc.perform(get("/api/v1/movies").param("sort", "unknown,desc"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_SORT"));

        // Query param validation -> 400 VALIDATION_ERROR
        mockMvc.perform(get("/api/v1/movies").param("page", "-1").param("size", "200"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        // Invalid date format -> 400 MALFORMED_REQUEST
        mockMvc.perform(get("/api/v1/movies").param("createdFrom", "not-a-date"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("MALFORMED_REQUEST"));

        // Method not allowed -> 405
        mockMvc.perform(patch("/api/v1/movies/1"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"));
    }

    @Test
    void corsAllowsConfiguredOriginAndRejectsUnknownOrigin() throws Exception {
        mockMvc.perform(
                        options("/api/v1/movies")
                                .header(HttpHeaders.ORIGIN, "http://localhost:5173")
                                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "PUT")
                                .header(HttpHeaders.ACCESS_CONTROL_REQUEST_HEADERS, "Content-Type"))
                .andExpect(status().isOk())
                .andExpect(
                        header().string(
                                        HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN,
                                        "http://localhost:5173"))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"));

        MvcResult rejected =
                mockMvc.perform(
                                get("/api/v1/movies")
                                        .header(HttpHeaders.ORIGIN, "http://evil.example.com"))
                        .andExpect(status().isForbidden())
                        .andExpect(
                                content()
                                        .contentTypeCompatibleWith(
                                                MediaType.APPLICATION_PROBLEM_JSON))
                        .andReturn();

        JsonNode body = jsonMapper.readTree(rejected.getResponse().getContentAsString());
        assertThat(body.get("code").asString()).isEqualTo("FORBIDDEN");
    }

    @Test
    void streamEndpointSupportsRangePartialContentAndRejectsWmv() throws Exception {
        Path mp4 = mediaTempDir.resolve("sample.mp4");
        Files.write(mp4, "0123456789abcdefghij".getBytes(StandardCharsets.UTF_8));

        MvcResult createdMp4 =
                mockMvc.perform(
                                post("/api/v1/movies")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(
                                                "{\"uid\":\"stream-mp4\",\"title\":\"Stream"
                                                    + " MP4\",\"path\":\"\\\\\\\\192.168.1.50\\\\Vol2\\\\sample.mp4\"}"))
                        .andExpect(status().isCreated())
                        .andReturn();
        long mp4Id =
                jsonMapper
                        .readTree(createdMp4.getResponse().getContentAsString())
                        .get("id")
                        .asLong();

        mockMvc.perform(
                        get("/api/v1/movies/{id}/stream", mp4Id)
                                .header(HttpHeaders.RANGE, "bytes=0-9"))
                .andExpect(status().isPartialContent())
                .andExpect(header().string(HttpHeaders.ACCEPT_RANGES, "bytes"))
                .andExpect(content().contentType("video/mp4"))
                .andExpect(content().bytes("0123456789".getBytes(StandardCharsets.UTF_8)));

        // Without Range header -> 200 OK full resource with Accept-Ranges: bytes
        mockMvc.perform(get("/api/v1/movies/{id}/stream", mp4Id))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCEPT_RANGES, "bytes"))
                .andExpect(content().contentType("video/mp4"))
                .andExpect(
                        content().bytes("0123456789abcdefghij".getBytes(StandardCharsets.UTF_8)));

        MvcResult createdWmv =
                mockMvc.perform(
                                post("/api/v1/movies")
                                        .contentType(MediaType.APPLICATION_JSON)
                                        .content(
                                                "{\"uid\":\"stream-wmv\",\"title\":\"Stream"
                                                    + " WMV\",\"path\":\"\\\\\\\\192.168.1.50\\\\Vol2\\\\clip.wmv\"}"))
                        .andExpect(status().isCreated())
                        .andReturn();
        long wmvId =
                jsonMapper
                        .readTree(createdWmv.getResponse().getContentAsString())
                        .get("id")
                        .asLong();

        mockMvc.perform(get("/api/v1/movies/{id}/stream", wmvId))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA_FORMAT"));

        // Transcode rejects negative start with 400 and missing file with 404
        mockMvc.perform(get("/api/v1/movies/{id}/transcode", wmvId).param("start", "-1"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("VALIDATION_ERROR"));

        mockMvc.perform(get("/api/v1/movies/{id}/transcode", wmvId))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));

        // Stream info returns direct for existing mp4 and invalid HLS mode returns 400
        mockMvc.perform(get("/api/v1/movies/{id}/stream-info", mp4Id))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.movieId").value(mp4Id))
                .andExpect(jsonPath("$.mode").value("direct"));

        mockMvc.perform(get("/api/v1/movies/{id}/hls/invalid/0/index.m3u8", mp4Id))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_RANGE"));

        mockMvc.perform(get("/api/v1/movies/{id}/hls/audio/0/seg_00000.ts", mp4Id))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void pictureEndpointsBrowseFoldersAndServeImagesSecurely() throws Exception {
        Path picturesRoot = mediaTempDir.resolve("Pictures");
        Path albumDir = picturesRoot.resolve("AlbumA");
        Files.createDirectories(albumDir);
        Files.write(albumDir.resolve("photo1.jpg"), new byte[] {(byte) 0xFF, (byte) 0xD8, 0x00});
        Files.write(picturesRoot.resolve("root.png"), new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47});

        mockMvc.perform(get("/api/v1/pictures/browse"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currentPath").value(""))
                .andExpect(jsonPath("$.folders[0].name").value("AlbumA"))
                .andExpect(jsonPath("$.folders[0].imageCount").value(1))
                .andExpect(jsonPath("$.folders[0].coverImagePath").value("AlbumA/photo1.jpg"))
                .andExpect(jsonPath("$.images[0].name").value("root.png"));

        mockMvc.perform(get("/api/v1/pictures/file").param("path", "AlbumA/photo1.jpg"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_JPEG));

        mockMvc.perform(get("/api/v1/pictures/browse").param("path", "../secret"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("RESOURCE_NOT_FOUND"));

        // DB-backed picture catalog + stats (author, favorite, start/end pages) + access count
        Files.write(albumDir.resolve("photo2.jpg"), new byte[] {(byte) 0xFF, (byte) 0xD8, 0x01});
        Files.write(albumDir.resolve("photo3.jpg"), new byte[] {(byte) 0xFF, (byte) 0xD8, 0x02});
        pictureStatsRepository.deleteAll();
        pictureInfoRepository.deleteAll();
        PictureInfo savedPic =
                pictureInfoRepository.save(
                        new PictureInfo(
                                "pic-uid-1",
                                "AlbumA",
                                "\\\\192.168.1.50\\Vol1\\Pictures\\AlbumA",
                                "AlbumA",
                                "AlbumA/photo1.jpg",
                                3,
                                LocalDate.of(2026, 12, 28)));

        mockMvc.perform(get("/api/v1/pictures/all"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].uid").value("pic-uid-1"))
                .andExpect(jsonPath("$[0].startPage").value(1));

        mockMvc.perform(
                        put("/api/v1/pictures/{uid}/stats", "pic-uid-1")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content(
                                        "{\"author\":\"AuthorA\",\"favoriteLevel\":4,"
                                            + "\"keywords\":\"art\",\"startPage\":2,\"endPage\":3}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.author").value("AuthorA"))
                .andExpect(jsonPath("$.favoriteLevel").value(4))
                .andExpect(jsonPath("$.startPage").value(2))
                .andExpect(jsonPath("$.endPage").value(3))
                .andExpect(jsonPath("$.coverImage").value("AlbumA/photo2.jpg"));

        mockMvc.perform(get("/api/v1/pictures/{id}/pages", savedPic.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalPages").value(3))
                .andExpect(jsonPath("$.pages.length()").value(2))
                .andExpect(jsonPath("$.pages[0].pageNumber").value(2))
                .andExpect(jsonPath("$.pages[1].pageNumber").value(3));

        mockMvc.perform(post("/api/v1/pictures/{uid}/access", "pic-uid-1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessCount").value(1));
    }

    @Test
    void adminEndpointsStatusJobsThumbnailDiffAndRegisterWorkEndToEnd() throws Exception {
        Path thumbsDir = mediaTempDir.resolve("Thumbnails");
        Path picsRoot = mediaTempDir.resolve("Pictures");
        Path albumDir = picsRoot.resolve("ZAdminAlbum");
        Files.createDirectories(thumbsDir);
        Files.createDirectories(albumDir);
        Path photoFile = albumDir.resolve("01.jpg");
        Files.write(photoFile, new byte[] {(byte) 0xFF, (byte) 0xD8, 0x00});
        Files.write(thumbsDir.resolve("orphan-thumb.jpg"), new byte[] {1, 2, 3});

        try {
            mockMvc.perform(get("/api/v1/admin/status"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.picturesRootAccessible").value(true))
                    .andExpect(jsonPath("$.thumbnailsDirAccessible").value(true))
                    .andExpect(jsonPath("$.thumbnailCount").value(1));

            mockMvc.perform(get("/api/v1/admin/thumbnails/diff"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.orphanedCount").value(1));

            mockMvc.perform(post("/api/v1/admin/thumbnails/delete-orphans"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.deletedCount").value(1));

            MvcResult regResult =
                    mockMvc.perform(
                                    post("/api/v1/admin/jobs/pictures-register")
                                            .contentType(MediaType.APPLICATION_JSON)
                                            .content("{\"mode\":\"all\",\"prune\":false}"))
                            .andExpect(status().isAccepted())
                            .andExpect(jsonPath("$.type").value("pictures-register"))
                            .andReturn();

            String jobId =
                    jsonMapper
                            .readTree(regResult.getResponse().getContentAsString())
                            .get("jobId")
                            .asString();

            String finalStatus = "RUNNING";
            for (int i = 0; i < 100 && "RUNNING".equals(finalStatus); i++) {
                MvcResult poll =
                        mockMvc.perform(get("/api/v1/admin/jobs/{jobId}", jobId))
                                .andExpect(status().isOk())
                                .andReturn();
                finalStatus =
                        jsonMapper
                                .readTree(poll.getResponse().getContentAsString())
                                .get("status")
                                .asString();
                Thread.sleep(20L);
            }
            assertThat(finalStatus).isEqualTo("COMPLETED");

            mockMvc.perform(get("/api/v1/admin/jobs"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").isNotEmpty());

            mockMvc.perform(post("/api/v1/admin/movies/cleanup-execute"))
                    .andExpect(status().isConflict())
                    .andExpect(jsonPath("$.code").value("CONFLICT"));

            mockMvc.perform(
                            post("/api/v1/admin/jobs/movies-register")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content("{\"mode\":\"uid\",\"uid\":\"\"}"))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.code").value("INVALID_RANGE"));

            mockMvc.perform(
                            post("/api/v1/admin/jobs/thumbnails-generate")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content("{\"mode\":\"missing\"}"))
                    .andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.type").value("thumbnails-generate"));

            mockMvc.perform(get("/api/v1/search-presets"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").isNotEmpty());

            mockMvc.perform(
                            put("/api/v1/admin/search-presets")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            "{\"items\":[{\"label\":\"テスト1\",\"value\":\"A||B\"},"
                                                    + "{\"label\":\"テスト2\",\"value\":\"C\"}]}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(2))
                    .andExpect(jsonPath("$[0].label").value("テスト1"))
                    .andExpect(jsonPath("$[0].value").value("A||B"));

            mockMvc.perform(get("/api/v1/search-presets"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(2))
                    .andExpect(jsonPath("$[1].label").value("テスト2"));

            mockMvc.perform(get("/api/v1/ui-theme"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.theme").value("classic"))
                    .andExpect(jsonPath("$.animation").value("subtle"));

            mockMvc.perform(
                            put("/api/v1/admin/ui-theme")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content("{\"theme\":\"cyber\",\"animation\":\"rich\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.theme").value("cyber"))
                    .andExpect(jsonPath("$.animation").value("rich"));

            mockMvc.perform(get("/api/v1/ui-theme"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.theme").value("cyber"))
                    .andExpect(jsonPath("$.animation").value("rich"));

            mockMvc.perform(get("/api/v1/vlc-scenarios"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(0));

            mockMvc.perform(
                            put("/api/v1/admin/vlc-scenarios")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            "{\"items\":[{\"id\":\"sc-1\",\"name\":\"名シーン6選\","
                                                    + "\"description\":\"お気に入り\","
                                                    + "\"tags\":[\"推し\",\"見比べ\"],"
                                                    + "\"pinned\":true,"
                                                    + "\"slots\":[{\"movieId\":1,\"uid\":\"uid-1\","
                                                    + "\"startTimeSeconds\":120}]}]}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(1))
                    .andExpect(jsonPath("$[0].name").value("名シーン6選"))
                    .andExpect(jsonPath("$[0].tags[0]").value("推し"))
                    .andExpect(jsonPath("$[0].pinned").value(true))
                    .andExpect(jsonPath("$[0].slots[0].startTimeSeconds").value(120));

            mockMvc.perform(get("/api/v1/vlc-scenarios"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(1))
                    .andExpect(jsonPath("$[0].id").value("sc-1"))
                    .andExpect(jsonPath("$[0].tags[0]").value("推し"))
                    .andExpect(jsonPath("$[0].pinned").value(true));

            // Update order, add second scenario, then delete first in PostgreSQL
            mockMvc.perform(
                            put("/api/v1/admin/vlc-scenarios")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            "{\"items\":[{\"id\":\"sc-2\",\"name\":\"2番目\","
                                                    + "\"description\":\"\",\"tags\":[],"
                                                    + "\"pinned\":false,"
                                                    + "\"slots\":[{\"movieId\":2,\"uid\":\"uid-2\","
                                                    + "\"startTimeSeconds\":0}]}]}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(1))
                    .andExpect(jsonPath("$[0].id").value("sc-2"));

            mockMvc.perform(get("/api/v1/vlc-scenarios"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(1))
                    .andExpect(jsonPath("$[0].id").value("sc-2"));

            // Play history end-to-end against PostgreSQL (record, repeat chronological, delete,
            // clear)
            mockMvc.perform(
                            post("/api/v1/movies")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            "{\"uid\":\"hist-uid-1\",\"title\":\"History Movie\","
                                                    + "\"path\":\"/v/hist.mp4\",\"duration\":600}"))
                    .andExpect(status().isCreated());

            mockMvc.perform(
                            post("/api/v1/play-history")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content("{\"uids\":[\"hist-uid-1\"],\"source\":\"vlc\"}"))
                    .andExpect(status().isNoContent());

            mockMvc.perform(
                            post("/api/v1/play-history")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content("{\"uids\":[\"hist-uid-1\"],\"source\":\"stream\"}"))
                    .andExpect(status().isNoContent());

            MvcResult histListRes =
                    mockMvc.perform(get("/api/v1/play-history"))
                            .andExpect(status().isOk())
                            .andExpect(jsonPath("$.length()").value(2))
                            .andExpect(jsonPath("$[0].uid").value("hist-uid-1"))
                            .andExpect(jsonPath("$[0].source").value("stream"))
                            .andExpect(jsonPath("$[1].source").value("vlc"))
                            .andReturn();

            long latestHistId =
                    jsonMapper
                            .readTree(histListRes.getResponse().getContentAsString())
                            .get(0)
                            .get("historyId")
                            .asLong();

            mockMvc.perform(delete("/api/v1/play-history/{id}", latestHistId))
                    .andExpect(status().isNoContent());

            mockMvc.perform(get("/api/v1/play-history"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(1));

            mockMvc.perform(delete("/api/v1/play-history"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.deletedCount").value(1));

            mockMvc.perform(get("/api/v1/play-history"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(0));

            mockMvc.perform(get("/api/v1/admin/duplicates/latest"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.groups").isArray());

            MvcResult dupResult =
                    mockMvc.perform(
                                    post("/api/v1/admin/jobs/movies-duplicate-scan")
                                            .contentType(MediaType.APPLICATION_JSON)
                                            .content("{\"mode\":\"code-title\"}"))
                            .andExpect(status().isAccepted())
                            .andExpect(jsonPath("$.type").value("movies-duplicate-scan"))
                            .andReturn();
            String dupJobId =
                    jsonMapper
                            .readTree(dupResult.getResponse().getContentAsString())
                            .get("jobId")
                            .asString();
            String dupStatus = "RUNNING";
            for (int i = 0; i < 100 && "RUNNING".equals(dupStatus); i++) {
                MvcResult poll =
                        mockMvc.perform(get("/api/v1/admin/jobs/{jobId}", dupJobId))
                                .andExpect(status().isOk())
                                .andReturn();
                dupStatus =
                        jsonMapper
                                .readTree(poll.getResponse().getContentAsString())
                                .get("status")
                                .asString();
                Thread.sleep(20L);
            }
            assertThat(dupStatus).isEqualTo("COMPLETED");

            // End-to-end duplicate trash with stats merge
            Path trashSourceFile = mediaTempDir.resolve("dup-trash.wmv");
            Files.writeString(trashSourceFile, "trash-video");
            Path trashThumb = thumbsDir.resolve("dup-del-uid.jpg");
            Files.writeString(trashThumb, "thumb-bytes");
            MvcResult keepRes =
                    mockMvc.perform(
                                    post("/api/v1/movies")
                                            .contentType(MediaType.APPLICATION_JSON)
                                            .content(
                                                    "{\"uid\":\"dup-keep-uid\",\"title\":\"BKD-999.mp4\","
                                                        + "\"path\":\"\\\\\\\\192.168.1.50\\\\Vol2\\\\keep.mp4\","
                                                        + "\"duration\":3600}"))
                            .andExpect(status().isCreated())
                            .andReturn();
            long keepId =
                    jsonMapper
                            .readTree(keepRes.getResponse().getContentAsString())
                            .get("id")
                            .asLong();

            MvcResult delRes =
                    mockMvc.perform(
                                    post("/api/v1/movies")
                                            .contentType(MediaType.APPLICATION_JSON)
                                            .content(
                                                    "{\"uid\":\"dup-del-uid\",\"title\":\"BKD-999.wmv\","
                                                        + "\"path\":\"\\\\\\\\192.168.1.50\\\\Vol2\\\\dup-trash.wmv\","
                                                        + "\"duration\":3600}"))
                            .andExpect(status().isCreated())
                            .andReturn();
            long delId =
                    jsonMapper
                            .readTree(delRes.getResponse().getContentAsString())
                            .get("id")
                            .asLong();

            mockMvc.perform(
                            put("/api/v1/movies/{uid}/stats", "dup-del-uid")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            "{\"accessCount\":7,\"favoriteLevel\":5,"
                                                    + "\"keywords\":\"fav\"}"))
                    .andExpect(status().isOk());

            mockMvc.perform(
                            post("/api/v1/admin/duplicates/trash")
                                    .contentType(MediaType.APPLICATION_JSON)
                                    .content(
                                            "{\"targetMovieId\":"
                                                    + delId
                                                    + ",\"mergeIntoMovieId\":"
                                                    + keepId
                                                    + "}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.fileAction").value("MOVED_TO_TRASH"))
                    .andExpect(jsonPath("$.thumbnailDeleted").value(true))
                    .andExpect(jsonPath("$.statsMerged").value(true));

            mockMvc.perform(get("/api/v1/movies/{id}", keepId))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.accessCount").value(7))
                    .andExpect(jsonPath("$.favoriteLevel").value(5))
                    .andExpect(jsonPath("$.keywords").value("fav"));

            mockMvc.perform(get("/api/v1/movies/{id}", delId)).andExpect(status().isNotFound());

            // Thumbnail failure tracking: record, list, remove single, clear all
            thumbnailFailureService.recordFailure("dup-keep-uid", "フレーム抽出に失敗しました");
            thumbnailFailureService.recordFailure("dup-keep-uid", "再失敗テスト");

            mockMvc.perform(get("/api/v1/admin/thumbnails/failures"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(1))
                    .andExpect(jsonPath("$[0].uid").value("dup-keep-uid"))
                    .andExpect(jsonPath("$[0].failCount").value(2))
                    .andExpect(jsonPath("$[0].reason").value("再失敗テスト"));

            mockMvc.perform(delete("/api/v1/admin/thumbnails/failures/{uid}", "dup-keep-uid"))
                    .andExpect(status().isNoContent());

            mockMvc.perform(get("/api/v1/admin/thumbnails/failures"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.length()").value(0));

            thumbnailFailureService.recordFailure("dup-keep-uid", "クリアテスト");
            mockMvc.perform(delete("/api/v1/admin/thumbnails/failures"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.clearedCount").value(1));
        } finally {
            Files.deleteIfExists(photoFile);
            Files.deleteIfExists(albumDir);
        }
    }
}
