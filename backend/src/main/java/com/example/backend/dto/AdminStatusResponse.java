package com.example.backend.dto;

public record AdminStatusResponse(
        long movieCount,
        long movieStatsCount,
        long pictureCount,
        long pictureStatsCount,
        long thumbnailCount,
        int pendingZipCount,
        boolean ffmpegAvailable,
        boolean picturesRootAccessible,
        boolean thumbnailsDirAccessible) {}
