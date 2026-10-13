package io.hanui.cms.common;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.audit.service.AuditService;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.util.UrlPathHelper;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

/**
 * 모든 오류를 계약의 ErrorBody(JSON)로 — 스프링 기본 오류 화면(HTML)을 내지 않는다 (계약 "오류 본문").
 */
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    private static final UrlPathHelper PATH_HELPER = new UrlPathHelper();

    private final AuditService auditService;

    public ApiExceptionHandler(AuditService auditService) {
        this.auditService = auditService;
    }

    @ExceptionHandler(ApiException.class)
    public ResponseEntity<ErrorBody> handleApi(ApiException e, HttpServletRequest request) {
        // 업무 규칙으로 거부한 403도 변경 기록에 (로그인 거부는 AccountServiceImpl이 따로 남긴다)
        String path = PATH_HELPER.getPathWithinApplication(request);
        var auth = SecurityContextHolder.getContext().getAuthentication();
        if (e.getStatus() == HttpStatus.FORBIDDEN && auth != null && auth.getPrincipal() instanceof AdminUserVO && !path.equals("/api/admin/auth/login")) {
            auditService.denied(request.getMethod(), path, e.getMessage());
        }
        ResponseEntity.BodyBuilder res = ResponseEntity.status(e.getStatus());
        if (e.getRetryAfterSeconds() != null) res.header("Retry-After", String.valueOf(e.getRetryAfterSeconds()));
        return res.body(e.toBody());
    }

    @ExceptionHandler({HttpMessageNotReadableException.class, MethodArgumentTypeMismatchException.class, HttpMediaTypeNotSupportedException.class})
    public ResponseEntity<ErrorBody> handleBadRequest(Exception e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(ErrorBody.of("요청 형식이 올바르지 않습니다."));
    }

    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<ErrorBody> handleNotFound(NoResourceFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(ErrorBody.of("Not Found"));
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorBody> handleMethod(HttpRequestMethodNotSupportedException e) {
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED).body(ErrorBody.of("허용하지 않는 요청입니다."));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ErrorBody> handleTooLarge(MaxUploadSizeExceededException e) {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).body(ErrorBody.of("파일이 너무 큽니다. 20MB 이하로 올리세요."));
    }

    /** DB 연결이 끊기는 등 잠시 쓸 수 없을 때 — 500 대신 503 + Retry-After (연결은 커넥션 풀이 다시 맺는다) */
    @ExceptionHandler({org.springframework.dao.DataAccessResourceFailureException.class,
        org.springframework.transaction.CannotCreateTransactionException.class,
        org.springframework.dao.TransientDataAccessException.class})
    public ResponseEntity<ErrorBody> handleUnavailable(Exception e) {
        log.error("DB를 쓸 수 없습니다", e);
        return unavailable();
    }

    public static ResponseEntity<ErrorBody> unavailable() {
        return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).header("Retry-After", "30")
            .body(ErrorBody.of(UNAVAILABLE));
    }

    static final String UNAVAILABLE = "일시적으로 서비스를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요.";

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorBody> handleOther(Exception e) {
        log.error("처리하지 못한 오류", e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(ErrorBody.of("요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요."));
    }
}
