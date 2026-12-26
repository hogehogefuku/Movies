package com.example.backend.config;

import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.cors")
public class CorsProperties {

    private final List<String> allowedOrigins;

    public CorsProperties(List<String> allowedOrigins) {
        this.allowedOrigins = validateOrigins(allowedOrigins);
    }

    public List<String> getAllowedOrigins() {
        return allowedOrigins;
    }

    private static List<String> validateOrigins(List<String> rawOrigins) {
        if (rawOrigins == null || rawOrigins.isEmpty()) {
            throw new IllegalArgumentException(
                    "app.cors.allowed-origins must contain at least one explicit origin.");
        }
        List<String> normalized = new ArrayList<>();
        for (String raw : rawOrigins) {
            if (raw == null || raw.isBlank()) {
                throw new IllegalArgumentException("CORS allowed origin must not be blank.");
            }
            String trimmed = raw.trim();
            if (trimmed.contains("*")) {
                throw new IllegalArgumentException(
                        "Wildcard '*' is not allowed in app.cors.allowed-origins: " + trimmed);
            }
            normalized.add(trimmed);
        }
        return List.copyOf(normalized);
    }
}
