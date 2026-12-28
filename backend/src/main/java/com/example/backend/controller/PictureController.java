package com.example.backend.controller;

import com.example.backend.dto.PictureBrowseResponse;
import com.example.backend.dto.PicturePagesResponse;
import com.example.backend.dto.PictureResponse;
import com.example.backend.dto.PictureStatsRequest;
import com.example.backend.service.PictureService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/pictures")
@Tag(name = "Pictures", description = "静止画作品 DB 管理・NAS 画像配信 REST API")
public class PictureController {

    private final PictureService pictureService;

    public PictureController(PictureService pictureService) {
        this.pictureService = pictureService;
    }

    @GetMapping("/all")
    @Operation(summary = "静止画作品全件取得（picture_info LEFT JOIN picture_stats）")
    public ResponseEntity<List<PictureResponse>> findAll() {
        return ResponseEntity.ok(pictureService.findAll());
    }

    @GetMapping("/{id}/pages")
    @Operation(summary = "静止画作品のページ一覧取得（通常は startPage〜endPage のみ、includeAll=true で全ページ）")
    public ResponseEntity<PicturePagesResponse> getPages(
            @PathVariable("id") @Min(1) Long id,
            @RequestParam(name = "includeAll", defaultValue = "false") boolean includeAll) {
        return ResponseEntity.ok(pictureService.getPages(id, includeAll));
    }

    @PutMapping("/{uid}/stats")
    @Operation(summary = "静止画統計・範囲設定更新（作者名・お気に入り・キーワード・開始/終了ページ UPSERT）")
    public ResponseEntity<PictureResponse> upsertStats(
            @PathVariable("uid") @NotBlank @Size(max = 128) String uid,
            @Valid @RequestBody PictureStatsRequest request) {
        return ResponseEntity.ok(pictureService.upsertStats(uid, request));
    }

    @PostMapping("/{uid}/access")
    @Operation(summary = "静止画アクセス回数インクリメント（+1）")
    public ResponseEntity<PictureResponse> incrementAccessCount(
            @PathVariable("uid") @NotBlank @Size(max = 128) String uid) {
        return ResponseEntity.ok(pictureService.incrementAccessCount(uid));
    }

    @GetMapping("/browse")
    @Operation(summary = "静止画フォルダ内のサブフォルダ・画像一覧取得（NAS 直接ブラウズ）")
    public ResponseEntity<PictureBrowseResponse> browse(
            @RequestParam(name = "path", required = false, defaultValue = "") String path) {
        return ResponseEntity.ok(pictureService.browse(path));
    }

    @GetMapping("/file")
    @Operation(summary = "静止画ファイル配信（thumb=true で縮小サムネイル生成）")
    public ResponseEntity<Resource> getFile(
            @RequestParam(name = "path") String path,
            @RequestParam(name = "thumb", defaultValue = "false") boolean thumb) {
        PictureService.PictureFileResult result = pictureService.getImageFile(path, thumb);
        return ResponseEntity.ok()
                .contentType(result.contentType())
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=86400")
                .body(result.resource());
    }
}
