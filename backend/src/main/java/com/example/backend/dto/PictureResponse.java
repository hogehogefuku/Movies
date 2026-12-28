package com.example.backend.dto;

import java.time.LocalDate;

public record PictureResponse(
        Long id,
        String uid,
        String title,
        String path,
        String relativePath,
        String coverImage,
        Integer pageCount,
        LocalDate createdate,
        String author,
        Integer accessCount,
        Integer favoriteLevel,
        String keywords,
        Integer startPage,
        Integer endPage,
        boolean hasStats) {}
