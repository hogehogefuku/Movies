package com.example.backend.dto;

import java.time.LocalDate;

public record MovieSearchCriteria(
        String keyword,
        Integer uncensoredFlag,
        Integer mosaicRemovalFlag,
        Integer minDuration,
        Integer maxDuration,
        Integer minFavoriteLevel,
        Integer maxFavoriteLevel,
        Integer minAccessCount,
        LocalDate createdFrom,
        LocalDate createdTo,
        Boolean hasStats) {}
