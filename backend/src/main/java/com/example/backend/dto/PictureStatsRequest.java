package com.example.backend.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.hibernate.validator.constraints.Range;

public record PictureStatsRequest(
        @Size(max = 255, message = "作者名は255文字以内で入力してください。") String author,
        @Min(value = 0, message = "アクセス回数は0以上で入力してください。") Integer accessCount,
        @NotNull(message = "お気に入り度は必須です。") @Range(min = 0, max = 5, message = "お気に入り度は0〜5の範囲で入力してください。")
                Integer favoriteLevel,
        @Size(max = 2000, message = "キーワードは2000文字以内で入力してください。") String keywords,
        @NotNull(message = "開始ページは必須です。") @Min(value = 1, message = "開始ページは1以上で入力してください。") Integer startPage,
        @Min(value = 1, message = "終了ページは1以上で入力してください。") Integer endPage) {}
