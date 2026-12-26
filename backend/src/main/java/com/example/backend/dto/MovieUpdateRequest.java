package com.example.backend.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import org.hibernate.validator.constraints.Range;

public record MovieUpdateRequest(
        @NotBlank(message = "タイトルは必須です。") @Size(max = 2056, message = "タイトルは2056文字以内です。") String title,
        @Size(max = 2056, message = "パスは2056文字以内です。") String path,
        LocalDate createdate,
        @NotNull(message = "必須です。") @Range(min = 0, max = 1, message = "0または1を指定してください。")
                Integer uncensoredFlag,
        @NotNull(message = "必須です。") @Range(min = 0, max = 1, message = "0または1を指定してください。")
                Integer mosaicRemovalFlag,
        @Min(value = 0, message = "再生時間は0以上で指定してください。") Integer duration) {}
