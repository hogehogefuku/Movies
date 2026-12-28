package com.example.backend.dto;

public record MovieStreamInfoResponse(
        Long movieId,
        String mode,
        String videoCodec,
        String audioCodec,
        Integer audioChannels,
        String reason) {}
