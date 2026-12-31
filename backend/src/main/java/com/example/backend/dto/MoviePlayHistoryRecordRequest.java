package com.example.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.Size;
import java.util.List;

public record MoviePlayHistoryRecordRequest(
        @NotEmpty(message = "1件以上必要です。") @Size(max = 20, message = "最大20件です。") List<@NotBlank String> uids,
        @Size(max = 32, message = "32文字以内です。") String source) {}
