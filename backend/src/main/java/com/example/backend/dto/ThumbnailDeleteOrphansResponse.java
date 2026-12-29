package com.example.backend.dto;

import java.util.List;

public record ThumbnailDeleteOrphansResponse(
        int deletedCount, int failedCount, List<String> failedFiles) {}
