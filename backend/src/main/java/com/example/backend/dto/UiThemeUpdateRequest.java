package com.example.backend.dto;

import jakarta.validation.constraints.NotBlank;

public record UiThemeUpdateRequest(
        @NotBlank(message = "テーマ ID は必須です。") String theme, String animation) {}
