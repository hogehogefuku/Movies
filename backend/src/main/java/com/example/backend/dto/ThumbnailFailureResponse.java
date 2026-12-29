package com.example.backend.dto;

import java.time.Instant;
import java.time.LocalDate;

public record ThumbnailFailureResponse(
        Long movieId,
        String uid,
        String title,
        String path,
        String extension,
        Integer duration,
        LocalDate createdate,
        int accessCount,
        int favoriteLevel,
        Long fileSizeBytes,
        String reason,
        int failCount,
        Instant failedAt) {}
