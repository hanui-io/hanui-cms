package io.hanui.cms.common;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.web.servlet.error.ErrorController;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.CannotCreateTransactionException;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 컨트롤러 밖(필터 등)에서 난 오류도 ErrorBody(JSON)로 — 스프링 기본 오류 모양·HTML을 내지 않는다.
 * 예: 요청마다 계정을 확인하는 필터에서 DB가 끊기면 503.
 */
@RestController
public class ApiErrorController implements ErrorController {

    private static final Logger log = LoggerFactory.getLogger(ApiErrorController.class);

    @RequestMapping("/error")
    public ResponseEntity<ErrorBody> error(HttpServletRequest request) {
        Throwable error = (Throwable) request.getAttribute(RequestDispatcher.ERROR_EXCEPTION);
        for (Throwable t = error; t != null; t = t.getCause()) {
            if (t instanceof DataAccessResourceFailureException || t instanceof CannotCreateTransactionException) {
                log.error("DB를 쓸 수 없습니다", error);
                return ApiExceptionHandler.unavailable();
            }
        }
        Object code = request.getAttribute(RequestDispatcher.ERROR_STATUS_CODE);
        HttpStatus status = HttpStatus.resolve(code instanceof Integer i ? i : 500);
        if (status == null) status = HttpStatus.INTERNAL_SERVER_ERROR;
        if (status.is5xxServerError()) {
            if (error != null) log.error("처리하지 못한 오류", error);
            return ResponseEntity.status(status).body(ErrorBody.of("요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요."));
        }
        return ResponseEntity.status(status).body(ErrorBody.of(status == HttpStatus.NOT_FOUND ? "Not Found" : "요청을 처리하지 못했습니다."));
    }
}
