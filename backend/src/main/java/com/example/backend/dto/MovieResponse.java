package com.example.backend.dto;

import com.example.backend.entity.MovieInfo;
import com.example.backend.entity.MovieStats;
import java.time.LocalDate;

public record MovieResponse(
        Long id,
        String uid,
        String title,
        String path,
        LocalDate createdate,
        Integer uncensoredFlag,
        Integer mosaicRemovalFlag,
        Integer duration,
        Integer accessCount,
        Integer favoriteLevel,
        String keywords,
        Boolean hasStats) {

    public static MovieResponse of(MovieInfo info, MovieStats stats) {
        return new MovieResponse(
                info.getId(),
                info.getUid(),
                info.getTitle(),
                info.getPath(),
                info.getCreatedate(),
                info.getUncensoredFlag(),
                info.getMosaicRemovalFlag(),
                info.getDuration(),
                stats != null ? stats.getAccessCount() : 0,
                stats != null ? stats.getFavoriteLevel() : 0,
                stats != null ? stats.getKeywords() : null,
                stats != null);
    }
}
