package com.example.backend.exception;

public class TranscoderUnavailableException extends RuntimeException {

    public TranscoderUnavailableException(String message) {
        super(message);
    }

    public TranscoderUnavailableException(String message, Throwable cause) {
        super(message, cause);
    }
}
