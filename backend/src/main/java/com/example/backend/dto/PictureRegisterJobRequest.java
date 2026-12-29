package com.example.backend.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;

public record PictureRegisterJobRequest(
        @Pattern(regexp = "^(days|day|all)$", message = "mode は days / day / all のいずれかを指定してください。")
                String mode,
        @Min(value = 1, message = "days は 1 以上で指定してください。") Integer days,
        @Pattern(regexp = "^\\d{4}-\\d{2}-\\d{2}$", message = "day は YYYY-MM-DD 形式で指定してください。") String day,
        Boolean prune) {}
