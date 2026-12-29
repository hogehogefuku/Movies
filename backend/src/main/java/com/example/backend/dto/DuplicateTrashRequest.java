package com.example.backend.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record DuplicateTrashRequest(
        @NotNull @Min(1) Long targetMovieId, @Min(1) Long mergeIntoMovieId) {}
