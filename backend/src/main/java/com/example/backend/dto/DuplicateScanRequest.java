package com.example.backend.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;

public record DuplicateScanRequest(
        @Pattern(
                        regexp = "^(duration-thumbnail|thumbnail-all|code-title|duration-only)$",
                        message =
                                "mode は duration-thumbnail / thumbnail-all / code-title /"
                                        + " duration-only のいずれかです。")
                String mode,
        @Min(0) @Max(60) Integer durationToleranceSec,
        @Min(50) @Max(100) Integer minSimilarityPercent,
        @Min(0) @Max(36000) Integer minDurationSec,
        Boolean excludeMosaicPairs,
        @Min(1) @Max(500) Integer maxGroups) {}
