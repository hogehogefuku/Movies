package com.example.backend.controller;

import com.example.backend.dto.MovieCreateRequest;
import com.example.backend.dto.MovieResponse;
import com.example.backend.dto.MovieSearchCriteria;
import com.example.backend.dto.MovieStatsRequest;
import com.example.backend.dto.MovieStreamInfoResponse;
import com.example.backend.dto.MovieUpdateRequest;
import com.example.backend.dto.PageResponse;
import com.example.backend.service.MovieHlsService;
import com.example.backend.service.MovieService;
import com.example.backend.service.MovieStreamService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.net.URI;
import java.time.LocalDate;
import java.util.List;
import org.springframework.core.io.Resource;
import org.springframework.core.io.support.ResourceRegion;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

@RestController
@RequestMapping("/api/v1/movies")
@Tag(name = "Movies", description = "movieinfo（主）＋ movie_stats（LEFT JOIN）動画管理 REST API")
public class MovieController {

    private static final MediaType HLS_PLAYLIST_MEDIA_TYPE =
            MediaType.valueOf("application/vnd.apple.mpegurl");
    private static final MediaType HLS_SEGMENT_MEDIA_TYPE = MediaType.valueOf("video/mp2t");

    private final MovieService movieService;
    private final MovieStreamService movieStreamService;
    private final MovieHlsService movieHlsService;

    public MovieController(
            MovieService movieService,
            MovieStreamService movieStreamService,
            MovieHlsService movieHlsService) {
        this.movieService = movieService;
        this.movieStreamService = movieStreamService;
        this.movieHlsService = movieHlsService;
    }

    @GetMapping("/all")
    @Operation(summary = "動画全件取得（フロントエンド一括キャッシュ・即時検索用）")
    public ResponseEntity<List<MovieResponse>> findAll() {
        return ResponseEntity.ok(movieService.findAll());
    }

    @GetMapping
    @Operation(summary = "動画一覧・複合検索")
    public ResponseEntity<PageResponse<MovieResponse>> search(
            @RequestParam(name = "q", required = false) String q,
            @RequestParam(name = "uncensoredFlag", required = false) @Min(0) @Max(1) Integer uncensoredFlag,
            @RequestParam(name = "mosaicRemovalFlag", required = false) @Min(0) @Max(1) Integer mosaicRemovalFlag,
            @RequestParam(name = "minDuration", required = false) @Min(0) Integer minDuration,
            @RequestParam(name = "maxDuration", required = false) @Min(0) Integer maxDuration,
            @RequestParam(name = "minFavoriteLevel", required = false) @Min(0) @Max(5) Integer minFavoriteLevel,
            @RequestParam(name = "maxFavoriteLevel", required = false) @Min(0) @Max(5) Integer maxFavoriteLevel,
            @RequestParam(name = "minAccessCount", required = false) @Min(0) Integer minAccessCount,
            @RequestParam(name = "createdFrom", required = false)
                    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                    LocalDate createdFrom,
            @RequestParam(name = "createdTo", required = false)
                    @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                    LocalDate createdTo,
            @RequestParam(name = "hasStats", required = false) Boolean hasStats,
            @RequestParam(name = "page", defaultValue = "0") @Min(0) int page,
            @RequestParam(name = "size", defaultValue = "20") @Min(1) @Max(100) int size,
            @RequestParam(name = "sort", defaultValue = "id,desc") String sort) {
        MovieSearchCriteria criteria =
                new MovieSearchCriteria(
                        q,
                        uncensoredFlag,
                        mosaicRemovalFlag,
                        minDuration,
                        maxDuration,
                        minFavoriteLevel,
                        maxFavoriteLevel,
                        minAccessCount,
                        createdFrom,
                        createdTo,
                        hasStats);
        return ResponseEntity.ok(movieService.search(criteria, page, size, sort));
    }

    @GetMapping("/{id}")
    @Operation(summary = "動画詳細取得（id 指定）")
    public ResponseEntity<MovieResponse> findById(@PathVariable("id") @Min(1) Long id) {
        return ResponseEntity.ok(movieService.findById(id));
    }

    @GetMapping(value = "/{id}/stream", headers = HttpHeaders.RANGE)
    @Operation(summary = "動画ストリーミング配信（.mp4 / .m4v・HTTP Range 206 部分応答）")
    public ResponseEntity<ResourceRegion> streamRange(
            @PathVariable("id") @Min(1) Long id, @RequestHeader HttpHeaders headers) {
        MovieStreamService.StreamResult result = movieStreamService.prepareStream(id, headers);
        return ResponseEntity.status(HttpStatus.PARTIAL_CONTENT)
                .contentType(result.contentType())
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .body(result.region());
    }

    @GetMapping(value = "/{id}/stream", headers = "!" + HttpHeaders.RANGE)
    @Operation(summary = "動画ストリーミング配信（.mp4 / .m4v・Range なし 200 全量応答）")
    public ResponseEntity<Resource> streamFull(
            @PathVariable("id") @Min(1) Long id, @RequestHeader HttpHeaders headers) {
        MovieStreamService.StreamResult result = movieStreamService.prepareStream(id, headers);
        return ResponseEntity.ok()
                .contentType(result.contentType())
                .header(HttpHeaders.ACCEPT_RANGES, "bytes")
                .body(result.resource());
    }

    @GetMapping("/{id}/transcode")
    @Operation(summary = "動画リアルタイム変換ストリーミング配信（.wmv / .avi 等・FFmpeg fMP4）")
    public ResponseEntity<StreamingResponseBody> transcode(
            @PathVariable("id") @Min(1) Long id,
            @RequestParam(name = "start", defaultValue = "0") @Min(0) long startSeconds) {
        MovieStreamService.TranscodeResult result =
                movieStreamService.prepareTranscode(id, startSeconds);
        return ResponseEntity.ok()
                .contentType(result.contentType())
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(result.body());
    }

    @GetMapping("/{id}/stream-info")
    @Operation(summary = "動画の最適ストリーミング方式判定（ffprobe による iPad 音声互換判定）")
    public ResponseEntity<MovieStreamInfoResponse> streamInfo(@PathVariable("id") @Min(1) Long id) {
        return ResponseEntity.ok(movieHlsService.inspectStreamInfo(id));
    }

    @GetMapping("/{id}/hls/{mode}/{start}/index.m3u8")
    @Operation(summary = "HLS プレイリスト配信（audio: 映像無劣化+音声AAC / full: 全面変換）")
    public ResponseEntity<String> hlsPlaylist(
            @PathVariable("id") @Min(1) Long id,
            @PathVariable("mode") String mode,
            @PathVariable("start") @Min(0) long startSeconds) {
        String playlist = movieHlsService.getPlaylist(id, mode, startSeconds);
        return ResponseEntity.ok()
                .contentType(HLS_PLAYLIST_MEDIA_TYPE)
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(playlist);
    }

    @GetMapping("/{id}/hls/{mode}/{start}/{segment}")
    @Operation(summary = "HLS セグメント（.ts）配信")
    public ResponseEntity<Resource> hlsSegment(
            @PathVariable("id") @Min(1) Long id,
            @PathVariable("mode") String mode,
            @PathVariable("start") @Min(0) long startSeconds,
            @PathVariable("segment") String segment) {
        Resource resource = movieHlsService.getSegment(id, mode, startSeconds, segment);
        return ResponseEntity.ok()
                .contentType(HLS_SEGMENT_MEDIA_TYPE)
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=3600")
                .body(resource);
    }

    @GetMapping("/uid/{uid}")
    @Operation(summary = "動画詳細取得（uid 指定）")
    public ResponseEntity<MovieResponse> findByUid(
            @PathVariable("uid") @NotBlank @Size(max = 128) String uid) {
        return ResponseEntity.ok(movieService.findByUid(uid));
    }

    @PostMapping
    @Operation(summary = "動画新規登録")
    public ResponseEntity<MovieResponse> create(@Valid @RequestBody MovieCreateRequest request) {
        MovieResponse created = movieService.create(request);
        URI location =
                ServletUriComponentsBuilder.fromCurrentRequest()
                        .path("/{id}")
                        .buildAndExpand(created.id())
                        .toUri();
        return ResponseEntity.created(location).body(created);
    }

    @PutMapping("/{id}")
    @Operation(summary = "動画情報更新")
    public ResponseEntity<MovieResponse> update(
            @PathVariable("id") @Min(1) Long id, @Valid @RequestBody MovieUpdateRequest request) {
        return ResponseEntity.ok(movieService.update(id, request));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "動画削除（紐づく統計情報も同時削除）")
    public ResponseEntity<Void> delete(@PathVariable("id") @Min(1) Long id) {
        movieService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @PutMapping("/{uid}/stats")
    @Operation(summary = "動画統計情報更新（UPSERT）")
    public ResponseEntity<MovieResponse> upsertStats(
            @PathVariable("uid") @NotBlank @Size(max = 128) String uid,
            @Valid @RequestBody MovieStatsRequest request) {
        return ResponseEntity.ok(movieService.upsertStats(uid, request));
    }

    @PostMapping("/{uid}/access")
    @Operation(summary = "動画アクセス回数インクリメント（+1）")
    public ResponseEntity<MovieResponse> incrementAccessCount(
            @PathVariable("uid") @NotBlank @Size(max = 128) String uid) {
        return ResponseEntity.ok(movieService.incrementAccessCount(uid));
    }
}
