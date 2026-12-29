package com.example.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SearchPresetItem(
        @NotBlank(message = "表示名は必須です。") @Size(max = 100, message = "表示名は100文字以内です。") String label,
        @NotBlank(message = "検索キーワードは必須です。") @Size(max = 500, message = "検索キーワードは500文字以内です。") String value) {}
