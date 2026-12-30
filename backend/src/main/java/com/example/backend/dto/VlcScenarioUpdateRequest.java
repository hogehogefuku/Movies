package com.example.backend.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;

public record VlcScenarioUpdateRequest(
        @NotNull(message = "シナリオ一覧を指定してください。") List<@Valid VlcScenarioItem> items) {}
