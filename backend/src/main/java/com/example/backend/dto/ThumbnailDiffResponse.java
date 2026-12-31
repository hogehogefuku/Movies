package com.example.backend.dto;

import java.util.List;

public record ThumbnailDiffResponse(
        int dbCount,
        int fileCount,
        int matchedCount,
        int missingCount,
        int excludedCount,
        int orphanedCount,
        List<MissingThumbnailItem> missingItems,
        List<OrphanedThumbnailItem> orphanedItems) {

    public record MissingThumbnailItem(Long id, String uid, String title) {}

    public record OrphanedThumbnailItem(String uid, String fileName) {}
}
