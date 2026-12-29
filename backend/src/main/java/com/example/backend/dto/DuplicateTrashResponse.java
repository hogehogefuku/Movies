package com.example.backend.dto;

public record DuplicateTrashResponse(
        Long deletedMovieId,
        String deletedUid,
        String fileAction,
        String trashedPath,
        boolean thumbnailDeleted,
        boolean statsMerged,
        Long mergedIntoMovieId) {}
