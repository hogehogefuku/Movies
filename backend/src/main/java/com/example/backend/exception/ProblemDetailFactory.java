package com.example.backend.exception;

import com.example.backend.dto.ValidationErrorDetail;
import java.net.URI;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.stereotype.Component;

@Component
public class ProblemDetailFactory {

    private final Clock clock;

    public ProblemDetailFactory(Clock clock) {
        this.clock = clock;
    }

    public ProblemDetail create(
            HttpStatus status, String type, String code, String detail, String instance) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(status, detail);
        problem.setType(URI.create(type));
        problem.setTitle(status.getReasonPhrase());
        if (instance != null && !instance.isBlank()) {
            problem.setInstance(URI.create(instance));
        }
        problem.setProperty("code", code);
        problem.setProperty(
                "timestamp",
                OffsetDateTime.now(clock).format(DateTimeFormatter.ISO_OFFSET_DATE_TIME));
        return problem;
    }

    public ProblemDetail createValidationError(
            String detail, String instance, List<ValidationErrorDetail> errors) {
        ProblemDetail problem =
                create(
                        HttpStatus.BAD_REQUEST,
                        "urn:problem-type:validation-error",
                        "VALIDATION_ERROR",
                        detail,
                        instance);
        problem.setProperty("errors", errors);
        return problem;
    }
}
