package com.example.backend.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import org.hibernate.validator.constraints.Range;

public record MovieCreateRequest(
        @NotBlank(message = "uid は必須です。") @Size(max = 128, message = "uid は128文字以内です。") String uid,
        @NotBlank(message = "タイトルは必須です。") @Size(max = 2056, message = "タイトルは2056文字以内です。") String title,
        @Size(max = 2056, message = "パスは2056文字以内です。") String path,
        LocalDate createdate,
        @Range(min = 0, max = 1, message = "0または1を指定してください。") Integer uncensoredFlag,
        @Range(min = 0, max = 1, message = "0または1を指定してください。") Integer mosaicRemovalFlag,
        @Min(value = 0, message = "再生時間は0以上で指定してください。") Integer duration) {}
