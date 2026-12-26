package com.example.backend.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Arrays;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.test.context.ActiveProfiles;

@ActiveProfiles("test")
class CorsPropertiesTest {

    @Test
    void validOriginsAreTrimmedAndStored() {
        CorsProperties props =
                new CorsProperties(List.of(" http://localhost:5173 ", "http://localhost:3000"));

        assertThat(props.getAllowedOrigins())
                .containsExactly("http://localhost:5173", "http://localhost:3000");
    }

    @Test
    void nullOrEmptyOriginsThrowIllegalArgumentException() {
        assertThatThrownBy(() -> new CorsProperties(null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new CorsProperties(List.of()))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void blankOrNullOriginElementThrowsIllegalArgumentException() {
        assertThatThrownBy(() -> new CorsProperties(List.of("   ")))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new CorsProperties(Arrays.asList("http://localhost:5173", null)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void wildcardOriginThrowsIllegalArgumentException() {
        assertThatThrownBy(() -> new CorsProperties(List.of("*")))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Wildcard");
        assertThatThrownBy(() -> new CorsProperties(List.of("http://*.example.com")))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
