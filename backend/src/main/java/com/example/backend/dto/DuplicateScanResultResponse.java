package com.example.backend.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record DuplicateScanResultResponse(
        String mode,
        Instant scannedAt,
        int totalMoviesScanned,
        int hashedThumbnailCount,
        int totalGroupCount,
        int returnedGroupCount,
        List<DuplicateGroup> groups) {

    public record DuplicateGroup(
            String groupKey,
            String reasonLabel,
            Integer similarityPercent,
            List<DuplicateMovieItem> movies) {}

    public record DuplicateMovieItem(
            Long id,
            String uid,
            String title,
            String path,
            String extension,
            boolean mosaicRemoval,
            Integer duration,
            LocalDate createdate,
            int accessCount,
            int favoriteLevel,
            String keywords,
            Long fileSizeBytes,
            boolean hasThumbnail) {}
}
