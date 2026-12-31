package com.example.backend.dto;

import java.time.Instant;

public record MoviePlayHistoryItem(
        Long historyId,
        Long movieId,
        String uid,
        String title,
        String path,
        Integer duration,
        int accessCount,
        int favoriteLevel,
        String source,
        Instant playedAt) {}
