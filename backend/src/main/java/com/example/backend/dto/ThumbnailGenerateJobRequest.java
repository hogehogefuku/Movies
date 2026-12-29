package com.example.backend.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record ThumbnailGenerateJobRequest(
        @Pattern(
                        regexp = "^(missing|days|day|all|uid)$",
                        message = "mode は missing / days / day / all / uid のいずれかを指定してください。")
                String mode,
        @Min(value = 1, message = "days は 1 以上で指定してください。") Integer days,
        @Pattern(regexp = "^\\d{4}-\\d{2}-\\d{2}$", message = "day は YYYY-MM-DD 形式で指定してください。") String day,
        @Size(max = 128, message = "uid は 128 文字以内で指定してください。") String uid,
        Boolean overwrite) {}
