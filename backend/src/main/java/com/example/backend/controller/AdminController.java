package com.example.backend.controller;

import com.example.backend.dto.AdminJobResponse;
import com.example.backend.dto.AdminStatusResponse;
import com.example.backend.dto.DuplicateScanRequest;
import com.example.backend.dto.DuplicateScanResultResponse;
import com.example.backend.dto.DuplicateTrashRequest;
import com.example.backend.dto.DuplicateTrashResponse;
import com.example.backend.dto.MovieCleanupExecuteResponse;
import com.example.backend.dto.MovieRegisterJobRequest;
import com.example.backend.dto.PictureRegisterJobRequest;
import com.example.backend.dto.SearchPresetItem;
import com.example.backend.dto.SearchPresetUpdateRequest;
import com.example.backend.dto.ThumbnailDeleteOrphansResponse;
import com.example.backend.dto.ThumbnailDiffResponse;
import com.example.backend.dto.ThumbnailFailureResponse;
import com.example.backend.dto.ThumbnailGenerateJobRequest;
import com.example.backend.dto.UiThemeResponse;
import com.example.backend.dto.UiThemeUpdateRequest;
import com.example.backend.dto.VlcScenarioItem;
import com.example.backend.dto.VlcScenarioUpdateRequest;
import com.example.backend.service.AdminDuplicateMovieService;
import com.example.backend.service.AdminJobService;
import com.example.backend.service.AdminMaintenanceService;
import com.example.backend.service.AdminMovieMediaService;
import com.example.backend.service.SearchPresetService;
import com.example.backend.service.ThumbnailFailureService;
import com.example.backend.service.UiThemeService;
import com.example.backend.service.VlcScenarioService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@Validated
@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {

    private final AdminJobService adminJobService;
    private final AdminMaintenanceService adminMaintenanceService;
    private final AdminMovieMediaService adminMovieMediaService;
    private final AdminDuplicateMovieService adminDuplicateMovieService;
    private final SearchPresetService searchPresetService;
    private final ThumbnailFailureService thumbnailFailureService;
    private final UiThemeService uiThemeService;
    private final VlcScenarioService vlcScenarioService;

    public AdminController(
            AdminJobService adminJobService,
            AdminMaintenanceService adminMaintenanceService,
            AdminMovieMediaService adminMovieMediaService,
            AdminDuplicateMovieService adminDuplicateMovieService,
            SearchPresetService searchPresetService,
            ThumbnailFailureService thumbnailFailureService,
            UiThemeService uiThemeService,
            VlcScenarioService vlcScenarioService) {
        this.adminJobService = adminJobService;
        this.adminMaintenanceService = adminMaintenanceService;
        this.adminMovieMediaService = adminMovieMediaService;
        this.adminDuplicateMovieService = adminDuplicateMovieService;
        this.searchPresetService = searchPresetService;
        this.thumbnailFailureService = thumbnailFailureService;
        this.uiThemeService = uiThemeService;
        this.vlcScenarioService = vlcScenarioService;
    }

    @GetMapping("/status")
    public AdminStatusResponse getStatus() {
        return adminMaintenanceService.getStatus();
    }

    @GetMapping("/jobs")
    public List<AdminJobResponse> listJobs() {
        return adminJobService.listJobs();
    }

    @GetMapping("/jobs/{jobId}")
    public AdminJobResponse getJob(@PathVariable @NotBlank String jobId) {
        return adminJobService.getJob(jobId);
    }

    @PostMapping("/jobs/{jobId}/cancel")
    public AdminJobResponse cancelJob(@PathVariable @NotBlank String jobId) {
        return adminJobService.cancelJob(jobId);
    }

    @PostMapping("/jobs/pictures-unzip")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AdminJobResponse startPictureUnzipJob() {
        return adminMaintenanceService.startPictureUnzipJob();
    }

    @PostMapping("/jobs/pictures-register")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AdminJobResponse startPictureRegisterJob(
            @Valid @RequestBody(required = false) PictureRegisterJobRequest request) {
        return adminMaintenanceService.startPictureRegisterJob(request);
    }

    @PostMapping("/jobs/pictures-unzip-and-register")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AdminJobResponse startPictureUnzipAndRegisterJob() {
        return adminMaintenanceService.startPictureUnzipAndRegisterJob();
    }

    @GetMapping("/thumbnails/diff")
    public ThumbnailDiffResponse getThumbnailDiff() {
        return adminMaintenanceService.getThumbnailDiff();
    }

    @PostMapping("/thumbnails/delete-orphans")
    public ThumbnailDeleteOrphansResponse deleteOrphanedThumbnails() {
        return adminMaintenanceService.deleteOrphanedThumbnails();
    }

    @PostMapping("/jobs/movies-cleanup-scan")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AdminJobResponse startMovieCleanupScanJob() {
        return adminMaintenanceService.startMovieCleanupScanJob();
    }

    @PostMapping("/movies/cleanup-execute")
    public MovieCleanupExecuteResponse executeMovieCleanup() {
        return adminMaintenanceService.executeMovieCleanup();
    }

    @PostMapping("/jobs/movies-register")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AdminJobResponse startMovieRegisterJob(
            @Valid @RequestBody(required = false) MovieRegisterJobRequest request) {
        return adminMovieMediaService.startMovieRegisterJob(request);
    }

    @PostMapping("/jobs/thumbnails-generate")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AdminJobResponse startThumbnailGenerateJob(
            @Valid @RequestBody(required = false) ThumbnailGenerateJobRequest request) {
        return adminMovieMediaService.startThumbnailGenerateJob(request);
    }

    @PostMapping("/jobs/movies-register-and-thumbnails")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AdminJobResponse startMovieRegisterAndThumbnailsJob(
            @Valid @RequestBody(required = false) MovieRegisterJobRequest request) {
        return adminMovieMediaService.startMovieRegisterAndThumbnailsJob(request);
    }

    @PutMapping("/search-presets")
    public List<SearchPresetItem> updateSearchPresets(
            @Valid @RequestBody SearchPresetUpdateRequest request) {
        return searchPresetService.savePresets(request.items());
    }

    @PutMapping("/ui-theme")
    public UiThemeResponse updateUiTheme(@Valid @RequestBody UiThemeUpdateRequest request) {
        return uiThemeService.saveTheme(request.theme(), request.animation());
    }

    @PutMapping("/vlc-scenarios")
    public List<VlcScenarioItem> updateVlcScenarios(
            @Valid @RequestBody VlcScenarioUpdateRequest request) {
        return vlcScenarioService.saveScenarios(request.items());
    }

    @PostMapping("/jobs/movies-duplicate-scan")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public AdminJobResponse startDuplicateScanJob(
            @Valid @RequestBody(required = false) DuplicateScanRequest request) {
        return adminDuplicateMovieService.startDuplicateScanJob(request);
    }

    @GetMapping("/duplicates/latest")
    public DuplicateScanResultResponse getLatestDuplicateScanResult() {
        return adminDuplicateMovieService.getLatestResult();
    }

    @PostMapping("/duplicates/trash")
    public DuplicateTrashResponse trashDuplicateMovie(
            @Valid @RequestBody DuplicateTrashRequest request) {
        return adminDuplicateMovieService.trashDuplicateMovie(request);
    }

    @GetMapping("/thumbnails/failures")
    public List<ThumbnailFailureResponse> listThumbnailFailures() {
        return thumbnailFailureService.listFailures();
    }

    @DeleteMapping("/thumbnails/failures/{uid}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void removeThumbnailFailure(@PathVariable @NotBlank String uid) {
        thumbnailFailureService.removeFailure(uid);
    }

    @DeleteMapping("/thumbnails/failures")
    public Map<String, Integer> clearAllThumbnailFailures() {
        return Map.of("clearedCount", thumbnailFailureService.clearAllFailures());
    }
}
