package com.example.backend.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record VlcScenarioSlot(
        @NotNull(message = "動画 ID は必須です。") @Min(value = 1, message = "動画 ID は 1 以上で指定してください。") Long movieId,
        @NotBlank(message = "動画 UID は必須です。") @Size(max = 256, message = "動画 UID は 256 文字以内です。") String uid,
        @Min(value = 0, message = "開始秒数は 0 以上で指定してください。") int startTimeSeconds) {}
