package com.example.backend.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.hibernate.validator.constraints.Range;

public record MovieStatsRequest(
        @Min(value = 0, message = "アクセス回数は0以上で指定してください。") Integer accessCount,
        @NotNull(message = "必須です。") @Range(min = 0, max = 10, message = "0〜10の範囲で指定してください。")
                Integer favoriteLevel,
        @Size(max = 2000, message = "キーワードは2000文字以内です。") String keywords) {}
