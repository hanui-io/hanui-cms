package io.hanui.cms.page.service;

import io.hanui.cms.common.Texts;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 고정 페이지 규칙 — packages/api/src/page-templates.ts와 같은 템플릿 정의·검증·문구 (PagePolicyTest가 fixtures/page-validation.json으로 비교).
 * 템플릿(구조)은 개발자가 코드로 정하고, 담당자는 템플릿이 허용한 칸만 편집한다. 새로 만들 수 있는 템플릿은 일반 페이지(basic)만.
 */
public final class PagePolicy {

    public record Field(String key, String label, boolean required, String kind) {}

    public record Template(String label, List<Field> fields, boolean bodyRequired, String bodyLabel) {}

    public static final Map<String, Template> TEMPLATES;

    static {
        Map<String, Template> t = new LinkedHashMap<>();
        t.put("basic", new Template("일반 페이지", List.of(), true, "본문"));
        t.put("location", new Template("오시는 길", List.of(
            new Field("address", "주소", true, "text"),
            new Field("phone", "대표전화", false, "tel"),
            new Field("mapUrl", "지도 링크", false, "url")), false, "교통 안내"));
        t.put("business-index", new Template("사업 목록", List.of(), false, "소개 문구"));
        TEMPLATES = java.util.Collections.unmodifiableMap(t);
    }

    public static final int TITLE_MAX = 200;
    public static final int PATH_MAX = 100;
    public static final List<String> NEW_TEMPLATES = List.of("basic");
    public static final List<String> RESERVED_ROOTS = List.of("board", "sitemap", "files", "api", "admin", "login", "search", "_nuxt", "__nuxt_error");
    private static final Pattern PATH = Pattern.compile("^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?){0,2}$");
    private static final Pattern PHONE = Pattern.compile("^[0-9][0-9-]{6,18}[0-9]$");
    /** JS \\s(유니코드 공백 포함)와 같게 — 전각 공백·줄바꿈 없는 공백이 든 주소도 거부 */
    private static final Pattern HTTP_URL = Pattern.compile("^https?://[^" + Texts.JS_SPACE_CHARS + "]+$", Pattern.CASE_INSENSITIVE);
    public static final int FIELD_MAX = 500;

    private PagePolicy() {}

    /** 입력한 주소 정리 — 앞뒤 공백·슬래시, 대문자 (page-templates.ts normalizePagePath) */
    public static String normalizePath(String raw) {
        return Texts.trim(raw).toLowerCase(Locale.ROOT).replaceAll("^/+|/+$", "");
    }

    /** 템플릿에 정의된 칸만, 앞뒤 공백 빼고 빈 값은 뺀다 (mock 저장과 같음, 템플릿 정의 순서). 칸 값은 글자·숫자·참거짓만 */
    public static Map<String, String> fieldsFor(String template, Map<String, ?> raw) {
        Map<String, String> fields = new LinkedHashMap<>();
        for (Field f : TEMPLATES.get(template).fields()) {
            Object v = raw == null ? null : raw.get(f.key());
            if (v != null && !(v instanceof String || v instanceof Number || v instanceof Boolean)) continue; // validateTypes가 400으로
            String value = v == null ? "" : Texts.trim(String.valueOf(v));
            if (!value.isEmpty()) fields.put(f.key(), value);
        }
        return fields;
    }

    /** 템플릿 칸에 글자가 아닌 값(객체·배열)이 오면 그 칸 오류 */
    public static Map<String, String> validateTypes(String template, Map<String, ?> raw) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (raw == null) return errors;
        for (Field f : TEMPLATES.get(template).fields()) {
            Object v = raw.get(f.key());
            if (v != null && !(v instanceof String || v instanceof Number || v instanceof Boolean)) errors.put(f.key(), "글자로 입력하세요.");
        }
        return errors;
    }

    /** 저장(draft)·게시(publish) 검증. emptyBody: 본문이 비었는지(도우미 isEmptyBody) */
    public static Map<String, String> validate(String title, Map<String, String> fields, String template, boolean publish, boolean emptyBody) {
        Template def = TEMPLATES.get(template);
        Map<String, String> errors = new LinkedHashMap<>();
        String t = Texts.trim(title);
        if (t.isEmpty()) errors.put("title", "제목을 입력하세요.");
        else if (t.length() > TITLE_MAX) errors.put("title", "제목은 " + TITLE_MAX + "자 이하로 입력하세요.");
        for (Field f : def.fields()) {
            String value = Texts.trim(fields.getOrDefault(f.key(), ""));
            if (value.isEmpty()) {
                if (publish && f.required()) errors.put(f.key(), withObject(f.label()) + " 입력하세요.");
                continue;
            }
            if (value.length() > FIELD_MAX) {
                errors.put(f.key(), FIELD_MAX + "자 이하로 입력하세요.");
                continue;
            }
            if ("tel".equals(f.kind()) && !PHONE.matcher(value).matches()) errors.put(f.key(), "숫자와 하이픈(-)으로 입력하세요. 예: 000-0000-0000");
            if ("url".equals(f.kind()) && !HTTP_URL.matcher(value).matches()) errors.put(f.key(), "http:// 또는 https://로 시작하는 주소를 입력하세요.");
        }
        if (publish && def.bodyRequired() && emptyBody) errors.put("body", withObject(def.bodyLabel()) + " 입력하세요.");
        return errors;
    }

    /** 페이지 추가 검증 (주소 중복은 서비스가 확인) */
    public static Map<String, String> validateCreate(String normalizedPath, String title, String template) {
        Map<String, String> errors = new LinkedHashMap<>();
        String path = normalizedPath;
        if (path.isEmpty()) errors.put("path", "주소를 입력하세요.");
        else if (path.length() > PATH_MAX) errors.put("path", "주소는 " + PATH_MAX + "자 이하로 입력하세요.");
        else if (!PATH.matcher(path).matches()) errors.put("path", "영문 소문자·숫자·하이픈(-)으로, 단계는 /로 나눠 3단계까지 입력하세요. 예: about/history");
        else if (RESERVED_ROOTS.contains(path.split("/")[0])) {
            errors.put("path", "\"" + path.split("/")[0] + "\"(으)로 시작하는 주소는 사이트가 이미 쓰고 있습니다. 다른 주소를 쓰세요.");
        }
        String t = Texts.trim(title);
        if (t.isEmpty()) errors.put("title", "제목을 입력하세요.");
        else if (t.length() > TITLE_MAX) errors.put("title", TITLE_MAX + "자 이하로 입력하세요.");
        if (template == null || !NEW_TEMPLATES.contains(template)) errors.put("template", "구성을 선택하세요.");
        return errors;
    }

    /** 받침에 따라 목적격 조사(을/를) — "주소를", "본문을" (page-templates.ts withObject) */
    static String withObject(String word) {
        int code = word.charAt(word.length() - 1) - 0xac00;
        if (code < 0 || code > 11171) return word + "을(를)";
        return word + (code % 28 == 0 ? "를" : "을");
    }
}
