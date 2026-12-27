package com.example.backend.exception;

import com.example.backend.dto.ValidationErrorDetail;
import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.MessageSourceResolvable;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.validation.FieldError;
import org.springframework.validation.method.ParameterValidationResult;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    private final ProblemDetailFactory problemDetailFactory;

    public GlobalExceptionHandler(ProblemDetailFactory problemDetailFactory) {
        this.problemDetailFactory = problemDetailFactory;
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ProblemDetail> handleResourceNotFound(
            ResourceNotFoundException ex, HttpServletRequest request) {
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.NOT_FOUND,
                        "urn:problem-type:resource-not-found",
                        "RESOURCE_NOT_FOUND",
                        ex.getMessage(),
                        request.getRequestURI());
        return toProblemResponse(HttpStatus.NOT_FOUND, problem);
    }

    @ExceptionHandler(InvalidSortException.class)
    public ResponseEntity<ProblemDetail> handleInvalidSort(
            InvalidSortException ex, HttpServletRequest request) {
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.BAD_REQUEST,
                        "urn:problem-type:invalid-sort",
                        "INVALID_SORT",
                        ex.getMessage(),
                        request.getRequestURI());
        return toProblemResponse(HttpStatus.BAD_REQUEST, problem);
    }

    @ExceptionHandler(InvalidRangeException.class)
    public ResponseEntity<ProblemDetail> handleInvalidRange(
            InvalidRangeException ex, HttpServletRequest request) {
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.BAD_REQUEST,
                        "urn:problem-type:invalid-range",
                        "INVALID_RANGE",
                        ex.getMessage(),
                        request.getRequestURI());
        return toProblemResponse(HttpStatus.BAD_REQUEST, problem);
    }

    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<ProblemDetail> handleConflict(
            ConflictException ex, HttpServletRequest request) {
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.CONFLICT,
                        "urn:problem-type:conflict",
                        "CONFLICT",
                        ex.getMessage(),
                        request.getRequestURI());
        return toProblemResponse(HttpStatus.CONFLICT, problem);
    }

    @ExceptionHandler(UnsupportedMediaFormatException.class)
    public ResponseEntity<ProblemDetail> handleUnsupportedMediaFormat(
            UnsupportedMediaFormatException ex, HttpServletRequest request) {
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                        "urn:problem-type:unsupported-media-format",
                        "UNSUPPORTED_MEDIA_FORMAT",
                        ex.getMessage(),
                        request.getRequestURI());
        return toProblemResponse(HttpStatus.UNSUPPORTED_MEDIA_TYPE, problem);
    }

    @ExceptionHandler(TranscoderUnavailableException.class)
    public ResponseEntity<ProblemDetail> handleTranscoderUnavailable(
            TranscoderUnavailableException ex, HttpServletRequest request) {
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.SERVICE_UNAVAILABLE,
                        "urn:problem-type:transcoder-unavailable",
                        "TRANSCODER_UNAVAILABLE",
                        ex.getMessage(),
                        request.getRequestURI());
        return toProblemResponse(HttpStatus.SERVICE_UNAVAILABLE, problem);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ProblemDetail> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex, HttpServletRequest request) {
        List<ValidationErrorDetail> errors = new ArrayList<>();
        for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
            errors.add(
                    new ValidationErrorDetail(
                            fieldError.getField(),
                            fieldError.getDefaultMessage() != null
                                    ? fieldError.getDefaultMessage()
                                    : "入力値が不正です。"));
        }
        ProblemDetail problem =
                problemDetailFactory.createValidationError(
                        "入力内容に誤りがあります。", request.getRequestURI(), errors);
        return toProblemResponse(HttpStatus.BAD_REQUEST, problem);
    }

    @ExceptionHandler(HandlerMethodValidationException.class)
    public ResponseEntity<ProblemDetail> handleHandlerMethodValidation(
            HandlerMethodValidationException ex, HttpServletRequest request) {
        List<ValidationErrorDetail> errors = new ArrayList<>();
        for (ParameterValidationResult result : ex.getParameterValidationResults()) {
            String paramName = result.getMethodParameter().getParameterName();
            String field = paramName != null ? paramName : "parameter";
            for (MessageSourceResolvable resolvable : result.getResolvableErrors()) {
                errors.add(
                        new ValidationErrorDetail(
                                field,
                                resolvable.getDefaultMessage() != null
                                        ? resolvable.getDefaultMessage()
                                        : "パラメータが不正です。"));
            }
        }
        ProblemDetail problem =
                problemDetailFactory.createValidationError(
                        "リクエストパラメータに誤りがあります。", request.getRequestURI(), errors);
        return toProblemResponse(HttpStatus.BAD_REQUEST, problem);
    }

    @ExceptionHandler({
        HttpMessageNotReadableException.class,
        MethodArgumentTypeMismatchException.class
    })
    public ResponseEntity<ProblemDetail> handleMalformedRequest(
            Exception ex, HttpServletRequest request) {
        LOG.debug("Malformed request on {}: {}", request.getRequestURI(), ex.getMessage());
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.BAD_REQUEST,
                        "urn:problem-type:malformed-request",
                        "MALFORMED_REQUEST",
                        "リクエスト形式が不正です。",
                        request.getRequestURI());
        return toProblemResponse(HttpStatus.BAD_REQUEST, problem);
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ProblemDetail> handleMethodNotAllowed(
            HttpRequestMethodNotSupportedException ex, HttpServletRequest request) {
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.METHOD_NOT_ALLOWED,
                        "urn:problem-type:method-not-allowed",
                        "METHOD_NOT_ALLOWED",
                        "このエンドポイントでは指定された HTTP メソッドは許可されていません。",
                        request.getRequestURI());
        return toProblemResponse(HttpStatus.METHOD_NOT_ALLOWED, problem);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ProblemDetail> handleUnexpected(
            Exception ex, HttpServletRequest request) {
        LOG.error("Unexpected error occurred on {}", request.getRequestURI(), ex);
        ProblemDetail problem =
                problemDetailFactory.create(
                        HttpStatus.INTERNAL_SERVER_ERROR,
                        "urn:problem-type:internal-server-error",
                        "INTERNAL_SERVER_ERROR",
                        "予期しないエラーが発生しました。",
                        request.getRequestURI());
        return toProblemResponse(HttpStatus.INTERNAL_SERVER_ERROR, problem);
    }

    private ResponseEntity<ProblemDetail> toProblemResponse(
            HttpStatus status, ProblemDetail problem) {
        return ResponseEntity.status(status)
                .contentType(MediaType.APPLICATION_PROBLEM_JSON)
                .body(problem);
    }
}
