package io.hanui.cms.common;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.util.Map;

/**
 * 오류 응답 (계약 ErrorBody) — /api·/files 아래 모든 4xx·5xx가 이 모양이다.
 * code는 기계용 구분값(계약 "오류 코드" 표), fieldErrors는 칸 이름 → 안내 문구.
 */
@JsonInclude(JsonInclude.Include.NON_EMPTY)
public record ErrorBody(String message, String code, Map<String, String> fieldErrors) {

    public static ErrorBody of(String message) {
        return new ErrorBody(message, null, null);
    }

    public static ErrorBody of(String message, String code) {
        return new ErrorBody(message, code, null);
    }
}
