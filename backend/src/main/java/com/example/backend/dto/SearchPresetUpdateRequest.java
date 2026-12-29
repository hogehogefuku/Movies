package com.example.backend.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

public record SearchPresetUpdateRequest(
        @NotNull @Size(max = 500) List<@Valid SearchPresetItem> items) {}
