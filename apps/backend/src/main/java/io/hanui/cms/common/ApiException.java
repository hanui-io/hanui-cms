package io.hanui.cms.common;

import java.util.Map;
import org.springframework.http.HttpStatus;

/** 계약에 정한 상태 코드·오류 코드로 응답할 업무 오류 */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final String code;
    private final Map<String, String> fieldErrors;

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

    public HttpStatus getStatus() {
        return status;
    }

    public ErrorBody toBody() {
        return new ErrorBody(getMessage(), code, fieldErrors);
    }
}
