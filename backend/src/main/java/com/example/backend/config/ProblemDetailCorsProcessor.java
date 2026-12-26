package com.example.backend.config;

import com.example.backend.exception.ProblemDetailFactory;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.web.cors.DefaultCorsProcessor;
import tools.jackson.databind.json.JsonMapper;

public class ProblemDetailCorsProcessor extends DefaultCorsProcessor {

    private final ProblemDetailFactory problemDetailFactory;
    private final JsonMapper jsonMapper;

    public ProblemDetailCorsProcessor(
            ProblemDetailFactory problemDetailFactory, JsonMapper jsonMapper) {
        this.problemDetailFactory = problemDetailFactory;
        this.jsonMapper = jsonMapper;
    }

    @Override
    protected void rejectRequest(ServerHttpResponse response) throws IOException {
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.FORBIDDEN,
                        "urn:problem-type:forbidden",
                        "FORBIDDEN",
                        "許可されていないオリジンからのリクエストです。",
                        null);
        response.setStatusCode(HttpStatus.FORBIDDEN);
        response.getHeaders().setContentType(MediaType.APPLICATION_PROBLEM_JSON);
        byte[] body = jsonMapper.writeValueAsString(problem).getBytes(StandardCharsets.UTF_8);
        response.getBody().write(body);
        response.flush();
    }
}
