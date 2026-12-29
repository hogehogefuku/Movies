package com.example.backend.dto;

import java.time.Instant;
import java.util.List;
import java.util.Map;

public record AdminJobResponse(
        String jobId,
        String type,
        String title,
        String status,
        int processed,
        int total,
        Instant startedAt,
        Instant finishedAt,
        String errorMessage,
        Map<String, Object> summary,
        List<String> logs) {}
