package io.hanui.cms.common;

import java.util.Map;
import org.springframework.http.HttpStatus;

/** 계약에 정한 상태 코드·오류 코드로 응답할 업무 오류 */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final Map<String, String> fieldErrors;
    /** 게시 전 검사 결과 (400 issues) */
    private java.util.List<?> issues;
    /** 429 등에서 Retry-After(초) 헤더로 보낼 값 */
    private Long retryAfterSeconds;

    public ApiException(HttpStatus status, String message) {
        this(status, message, null, null);
    }

    public ApiException(HttpStatus status, String message, String code, Map<String, String> fieldErrors) {
        super(message);
        this.status = status;
        this.code = code;
        this.fieldErrors = fieldErrors;
    }

    public static ApiException notFound(String message) {
        return new ApiException(HttpStatus.NOT_FOUND, message);
    }

    /** 입력 오류 400 — 계약 fieldErrors 키 */
    public static ApiException invalid(Map<String, String> fieldErrors) {
        return new ApiException(HttpStatus.BAD_REQUEST, "입력 내용을 확인하세요.", null, fieldErrors);
    }

    /** 409 + 오류 코드 (version-conflict·invalid-state·duplicate·last-admin·self-action·protected-page) */
    public static ApiException conflict(String code, String message) {
        return new ApiException(HttpStatus.CONFLICT, message, code, null);
    }

    public ApiException issues(java.util.List<?> list) {
        this.issues = list;
        return this;
    }

    public ApiException retryAfter(long seconds) {
        this.retryAfterSeconds = seconds;
        return this;
    }

    public Long getRetryAfterSeconds() {
        return retryAfterSeconds;
    }

    public String getCode() {
        return code;
    }

    public HttpStatus getStatus() {
        return status;
    }

    public ErrorBody toBody() {
        return new ErrorBody(getMessage(), code, fieldErrors, issues);
    }
}
