package com.example.backend.config;

import static org.assertj.core.api.Assertions.assertThat;

import com.example.backend.exception.ProblemDetailFactory;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.json.ProblemDetailJacksonMixin;
import org.springframework.http.server.ServletServerHttpResponse;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@ActiveProfiles("test")
class ProblemDetailCorsProcessorTest {

    @Test
    void rejectRequestWrites403ProblemJson() throws Exception {
        Clock fixedClock =
                Clock.fixed(Instant.parse("2026-12-26T06:00:00Z"), ZoneId.of("Asia/Tokyo"));
        ProblemDetailFactory factory = new ProblemDetailFactory(fixedClock);
        JsonMapper jsonMapper =
                JsonMapper.builder()
                        .addMixIn(ProblemDetail.class, ProblemDetailJacksonMixin.class)
                        .build();
        ProblemDetailCorsProcessor processor = new ProblemDetailCorsProcessor(factory, jsonMapper);
        MockHttpServletResponse servletResponse = new MockHttpServletResponse();

        processor.rejectRequest(new ServletServerHttpResponse(servletResponse));

        assertThat(servletResponse.getStatus()).isEqualTo(HttpStatus.FORBIDDEN.value());
        assertThat(servletResponse.getContentType())
                .startsWith(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        JsonNode body =
                jsonMapper.readTree(servletResponse.getContentAsString(StandardCharsets.UTF_8));
        assertThat(body.get("code").asString()).isEqualTo("FORBIDDEN");
        assertThat(body.get("status").asInt()).isEqualTo(403);
    }
}
