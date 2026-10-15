package io.hanui.cms.config;

import com.fasterxml.jackson.databind.JsonNode;
import io.hanui.cms.common.ApiException;
import java.lang.reflect.Type;
import java.util.Collection;
import java.util.Iterator;
import java.util.Map;
import org.springframework.core.MethodParameter;
import org.springframework.http.HttpInputMessage;
import org.springframework.http.HttpStatus;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.web.bind.annotation.ControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.RequestBodyAdviceAdapter;

/**
 * 요청 본문을 읽은 뒤 NUL(\u0000) 글자가 어디에든(키·값, 중첩 포함) 있으면 400 — PostgreSQL은 NUL을 저장하지 못해 그대로 두면 500이 난다.
 * JsonConfig의 글자 칸 검사는 JsonNode·Map으로 받는 본문(메뉴·설정·본문 CSS 등)을 거치지 않으므로 여기서 한 번 더 본다 (독립 검토 High).
 */
@ControllerAdvice
public class NulBodyAdvice extends RequestBodyAdviceAdapter {

    private static final int MAX_DEPTH = 200;

    @Override
    public boolean supports(MethodParameter parameter, Type targetType, Class<? extends HttpMessageConverter<?>> converterType) {
        return true;
    }

    @Override
    public Object afterBodyRead(Object body, HttpInputMessage inputMessage, MethodParameter parameter, Type targetType,
                                Class<? extends HttpMessageConverter<?>> converterType) {
        if (hasNul(body, 0)) throw new ApiException(HttpStatus.BAD_REQUEST, "요청 형식이 올바르지 않습니다.");
        return body;
    }

    static boolean hasNul(Object value, int depth) {
        if (value == null) return false;
        if (depth > MAX_DEPTH) return true; // 너무 깊은 본문은 확인하지 못하므로 거부
        if (value instanceof String s) return s.indexOf('\0') >= 0;
        if (value instanceof JsonNode n) {
            if (n.isTextual()) return n.textValue().indexOf('\0') >= 0;
            if (n.isObject()) {
                for (Iterator<Map.Entry<String, JsonNode>> it = n.fields(); it.hasNext(); ) {
                    Map.Entry<String, JsonNode> e = it.next();
                    if (e.getKey().indexOf('\0') >= 0 || hasNul(e.getValue(), depth + 1)) return true;
                }
            } else if (n.isArray()) {
                for (JsonNode c : n) if (hasNul(c, depth + 1)) return true;
            }
            return false;
        }
        if (value instanceof Map<?, ?> m) {
            for (Map.Entry<?, ?> e : m.entrySet()) if (hasNul(e.getKey(), depth + 1) || hasNul(e.getValue(), depth + 1)) return true;
            return false;
        }
        if (value instanceof Collection<?> c) {
            for (Object o : c) if (hasNul(o, depth + 1)) return true;
            return false;
        }
        if (value instanceof Record r) {
            for (var comp : r.getClass().getRecordComponents()) {
                try {
                    if (hasNul(comp.getAccessor().invoke(r), depth + 1)) return true;
                } catch (ReflectiveOperationException e) {
                    return true; // 확인하지 못하면 거부
                }
            }
        }
        return false;
    }
}
