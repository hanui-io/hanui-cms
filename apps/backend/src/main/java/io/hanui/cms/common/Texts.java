package io.hanui.cms.common;

import java.util.regex.Pattern;

/** 글자 정리 — 화면·mock(JS)과 같은 결과가 나오게 */
public final class Texts {

    /** JS String.prototype.trim이 지우는 공백(ECMAScript WhiteSpace + LineTerminator) — Java strip()과 다르다(줄바꿈 없는 공백·BOM 등) */
    /** JS 정규식 \\s와 같은 공백 문자 집합(문자 클래스 안에 넣어 쓴다) */
    public static final String JS_SPACE_CHARS = "\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF";
    private static final String JS_SPACE = "[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]";
    private static final Pattern EDGES = Pattern.compile("^" + JS_SPACE + "+|" + JS_SPACE + "+$");

    private Texts() {}

    /** JS trim과 같다. null은 "" */
    public static String trim(String value) {
        return value == null ? "" : EDGES.matcher(value).replaceAll("");
    }

    /** 주소 값 page·size 등 — 숫자가 아니면 기본값 (mock: Number(x) || 기본값) */
    public static int intOr(String value, int fallback) {
        if (value == null) return fallback;
        try {
            int n = (int) Double.parseDouble(Texts.trim(value));
            return n == 0 ? fallback : n;
        } catch (NumberFormatException e) {
            return fallback;
        }
    }
}
