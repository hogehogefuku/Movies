package com.example.backend.exception;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.lang.reflect.Method;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.support.DefaultMessageSourceResolvable;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.http.converter.json.ProblemDetailJacksonMixin;
import org.springframework.mock.http.MockHttpInputMessage;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.validation.BeanPropertyBindingResult;
import org.springframework.validation.FieldError;
import org.springframework.validation.method.ParameterValidationResult;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

@ActiveProfiles("test")
class GlobalExceptionHandlerTest {

    private static final Clock FIXED_CLOCK =
            Clock.fixed(Instant.parse("2026-12-26T06:30:00Z"), ZoneId.of("Asia/Tokyo"));

    private ProblemDetailFactory problemDetailFactory;
    private GlobalExceptionHandler handler;
    private JsonMapper jsonMapper;
    private MockHttpServletRequest request;

    @BeforeEach
    void setUp() {
        problemDetailFactory = new ProblemDetailFactory(FIXED_CLOCK);
        handler = new GlobalExceptionHandler(problemDetailFactory);
        jsonMapper =
                JsonMapper.builder()
                        .addMixIn(ProblemDetail.class, ProblemDetailJacksonMixin.class)
                        .build();
        request = new MockHttpServletRequest("GET", "/api/v1/sample-items/1");
    }

    @Test
    void handleResourceNotFoundReturns404ProblemDetailWithTopLevelCodeAndTimestamp() {
        ResponseEntity<ProblemDetail> response =
                handler.handleResourceNotFound(new ResourceNotFoundException("not found"), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getHeaders().getContentType())
                .isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
        JsonNode json = jsonMapper.readTree(jsonMapper.writeValueAsString(response.getBody()));
        assertThat(json.get("code").asString()).isEqualTo("RESOURCE_NOT_FOUND");
        assertThat(json.get("timestamp").asString()).isEqualTo("2026-12-26T15:30:00+09:00");
        assertThat(json.get("instance").asString()).isEqualTo("/api/v1/sample-items/1");
    }

    @Test
    void handleInvalidSortReturns400InvalidSort() {
        ResponseEntity<ProblemDetail> response =
                handler.handleInvalidSort(new InvalidSortException("bad sort"), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getProperties()).containsEntry("code", "INVALID_SORT");
    }

    @Test
    void handleInvalidRangeReturns400InvalidRange() {
        ResponseEntity<ProblemDetail> response =
                handler.handleInvalidRange(new InvalidRangeException("bad range"), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getProperties()).containsEntry("code", "INVALID_RANGE");
    }

    @Test
    void handleConflictReturns409Conflict() {
        ResponseEntity<ProblemDetail> response =
                handler.handleConflict(new ConflictException("duplicate uid"), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getProperties()).containsEntry("code", "CONFLICT");
    }

    @Test
    void handleUnsupportedMediaFormatReturns415() {
        ResponseEntity<ProblemDetail> response =
                handler.handleUnsupportedMediaFormat(
                        new UnsupportedMediaFormatException("wmv unsupported"), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getProperties())
                .containsEntry("code", "UNSUPPORTED_MEDIA_FORMAT");
    }

    @Test
    void handleTranscoderUnavailableReturns503() {
        ResponseEntity<ProblemDetail> response =
                handler.handleTranscoderUnavailable(
                        new TranscoderUnavailableException("ffmpeg missing"), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getProperties())
                .containsEntry("code", "TRANSCODER_UNAVAILABLE");
    }

    @Test
    void handleMethodArgumentNotValidMapsFieldErrorsIncludingNullDefaultMessage() throws Exception {
        BeanPropertyBindingResult bindingResult =
                new BeanPropertyBindingResult(new Object(), "req");
        bindingResult.addError(new FieldError("req", "title", "タイトルは必須です。"));
        bindingResult.addError(new FieldError("req", "description", null, false, null, null, null));
        Method method =
                GlobalExceptionHandlerTest.class.getDeclaredMethod("dummyMethod", String.class);
        MethodParameter parameter = new MethodParameter(method, 0);
        MethodArgumentNotValidException ex =
                new MethodArgumentNotValidException(parameter, bindingResult);

        ResponseEntity<ProblemDetail> response = handler.handleMethodArgumentNotValid(ex, request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        JsonNode json = jsonMapper.readTree(jsonMapper.writeValueAsString(response.getBody()));
        assertThat(json.get("code").asString()).isEqualTo("VALIDATION_ERROR");
        assertThat(json.get("errors").size()).isEqualTo(2);
        assertThat(json.get("errors").get(1).get("message").asString()).isEqualTo("入力値が不正です。");
    }

    @Test
    void handleHandlerMethodValidationMapsParameterErrorsIncludingNullParamNameAndMessage() {
        MethodParameter namedParam = mock(MethodParameter.class);
        when(namedParam.getParameterName()).thenReturn("page");
        ParameterValidationResult namedResult =
                new ParameterValidationResult(
                        namedParam,
                        -1,
                        List.of(new DefaultMessageSourceResolvable(new String[] {"Min"}, "0以上")),
                        null,
                        null,
                        null,
                        (err, sourceType) -> err);

        MethodParameter unnamedParam = mock(MethodParameter.class);
        when(unnamedParam.getParameterName()).thenReturn(null);
        ParameterValidationResult unnamedResult =
                new ParameterValidationResult(
                        unnamedParam,
                        0,
                        List.of(
                                new DefaultMessageSourceResolvable(
                                        new String[] {"Min"}, (String) null)),
                        null,
                        null,
                        null,
                        (err, sourceType) -> err);

        HandlerMethodValidationException ex = mock(HandlerMethodValidationException.class);
        when(ex.getParameterValidationResults()).thenReturn(List.of(namedResult, unnamedResult));

        ResponseEntity<ProblemDetail> response = handler.handleHandlerMethodValidation(ex, request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        JsonNode json = jsonMapper.readTree(jsonMapper.writeValueAsString(response.getBody()));
        assertThat(json.get("code").asString()).isEqualTo("VALIDATION_ERROR");
        assertThat(json.get("errors").get(0).get("field").asString()).isEqualTo("page");
        assertThat(json.get("errors").get(1).get("field").asString()).isEqualTo("parameter");
        assertThat(json.get("errors").get(1).get("message").asString()).isEqualTo("パラメータが不正です。");
    }

    @Test
    void handleMalformedRequestReturns400WithoutExposingInternalDetails() {
        HttpMessageNotReadableException ex =
                new HttpMessageNotReadableException(
                        "secret parse trace", new MockHttpInputMessage(new byte[0]));

        ResponseEntity<ProblemDetail> response = handler.handleMalformedRequest(ex, request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getDetail()).doesNotContain("secret");
        assertThat(response.getBody().getProperties()).containsEntry("code", "MALFORMED_REQUEST");
    }

    @Test
    void handleMethodNotAllowedReturns405() {
        ResponseEntity<ProblemDetail> response =
                handler.handleMethodNotAllowed(
                        new HttpRequestMethodNotSupportedException("PATCH"), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getProperties()).containsEntry("code", "METHOD_NOT_ALLOWED");
    }

    @Test
    void handleUnexpectedHidesInternalExceptionMessage() {
        ResponseEntity<ProblemDetail> response =
                handler.handleUnexpected(
                        new RuntimeException("jdbc:postgresql://secret-password"), request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(response.getBody()).isNotNull();
        assertThat(response.getBody().getDetail()).isEqualTo("予期しないエラーが発生しました。");
        assertThat(response.getBody().getDetail()).doesNotContain("secret");
        assertThat(response.getBody().getProperties())
                .containsEntry("code", "INTERNAL_SERVER_ERROR");
    }

    @Test
    void createWithNullOrBlankInstanceOmitsInstance() {
        ProblemDetail withNull =
                problemDetailFactory.create(
                        HttpStatus.FORBIDDEN,
                        "urn:problem-type:forbidden",
                        "FORBIDDEN",
                        "denied",
                        null);
        ProblemDetail withBlank =
                problemDetailFactory.create(
                        HttpStatus.FORBIDDEN,
                        "urn:problem-type:forbidden",
                        "FORBIDDEN",
                        "denied",
                        "   ");

        assertThat(withNull.getInstance()).isNull();
        assertThat(withBlank.getInstance()).isNull();
    }

    @SuppressWarnings("unused")
    private void dummyMethod(String value) {
        // helper for MethodParameter reflection
    }
}
