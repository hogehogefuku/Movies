package com.example.backend.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

public record VlcScenarioItem(
        @Size(max = 64, message = "ID は 64 文字以内です。") String id,
        @NotBlank(message = "シナリオ名は必須です。") @Size(max = 120, message = "120 文字以内です。") String name,
        @Size(max = 500, message = "メモは 500 文字以内です。") String description,
        @Size(max = 10, message = "タグは最大 10 件です。") List<String> tags,
        Boolean pinned,
        @NotEmpty(message = "1 件以上必要です。") @Size(max = 6, message = "最大 6 件です。") List<@Valid VlcScenarioSlot> slots) {}
