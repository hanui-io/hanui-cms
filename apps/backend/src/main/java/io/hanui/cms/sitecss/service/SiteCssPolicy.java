package io.hanui.cms.sitecss.service;

import com.fasterxml.jackson.databind.JsonNode;
import io.hanui.cms.common.ApiException;
import io.hanui.cms.common.Texts;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;

/**
 * 본문 CSS 올리기 확인 — 형식·개수·용량·rem 기준·감싸개 (mock readSiteCssInput·site-css.ts 상수와 같은 규칙·문구).
 * 실패는 400 message (계약: 칸 오류가 아니라 안내 문구 하나).
 */
public final class SiteCssPolicy {

    public static final int MAX_FILES = 20;
    public static final int MAX_BYTES = 1024 * 1024;
    public static final double REM_MIN = 8;
    public static final double REM_MAX = 32;
    public static final int HISTORY_MAX = 10;
    /** 변환 결과(공개 CSS) 최대 글자 수 */
    public static final int MAX_OUTPUT_CHARS = 3 * 1024 * 1024;
    /** JS Number()가 받는 10진수 모양 (16f·16d 같은 Java만의 모양은 거부) */
    private static final Pattern DECIMAL = Pattern.compile("^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?$");
    private static final Pattern WRAPPER = Pattern.compile("^[.#][A-Za-z_][\\w-]{0,58}$");
    private static final Pattern CSS_NAME = Pattern.compile("(?i).*\\.css$");

    /** 확인한 입력 — assets는 아직 거르지 않은 요청 값(이름 → 파일 id) */
    public record Checked(List<SiteCssDtos.Source> sources, double remBase, Double textBase, String wrapper, Map<String, String> requestedAssets) {}

    private SiteCssPolicy() {}

    public static Checked check(JsonNode body) {
        JsonNode sourcesNode = body.path("sources");
        if (!sourcesNode.isArray()) throw fail("CSS 파일 목록이 없습니다.");
        if (sourcesNode.size() > MAX_FILES) throw fail("CSS 파일은 한 번에 " + MAX_FILES + "개까지 올릴 수 있습니다.");
        List<SiteCssDtos.Source> sources = new ArrayList<>();
        for (JsonNode f : sourcesNode) sources.add(new SiteCssDtos.Source(text(f.path("name")), text(f.path("css"))));
        for (SiteCssDtos.Source s : sources) {
            if (!CSS_NAME.matcher(s.name()).matches() || s.name().length() > 200 || s.name().contains("/") || s.name().contains("\\")) {
                throw fail(".css 파일 이름(200자 이하, 경로 없이)만 올릴 수 있습니다.");
            }
        }
        if (new HashSet<>(sources.stream().map(SiteCssDtos.Source::name).toList()).size() != sources.size()) {
            throw fail("이름이 같은 CSS 파일이 있습니다. 이름을 바꾸거나 하나만 고르세요.");
        }
        long bytes = 0;
        for (SiteCssDtos.Source s : sources) bytes += s.css().getBytes(StandardCharsets.UTF_8).length;
        if (bytes > MAX_BYTES) throw fail("CSS 합계가 1MB를 넘습니다. 본문에 쓰는 CSS만 올리세요.");
        Double remBase = number(body.path("remBase"));
        if (remBase == null || !(remBase >= REM_MIN && remBase <= REM_MAX)) throw fail("rem 기준은 8~32px로 넣으세요.");
        JsonNode tb = body.path("textBase");
        Double textBase = tb.isMissingNode() || tb.isNull() ? null : number(tb);
        if ((!tb.isMissingNode() && !tb.isNull()) && (textBase == null || !(textBase >= REM_MIN && textBase <= REM_MAX))) {
            throw fail("본문 글자 크기는 8~32px로 넣으세요.");
        }
        String wrapper = Texts.trim(text(body.path("wrapper")));
        if (!wrapper.isEmpty() && !WRAPPER.matcher(wrapper).matches()) throw fail("본문 감싸개는 .contents나 #content처럼 클래스·id 하나로 넣으세요.");
        Map<String, String> assets = new LinkedHashMap<>();
        if (body.path("assets").isObject()) body.path("assets").fields().forEachRemaining(e -> assets.put(e.getKey(), text(e.getValue())));
        return new Checked(sources, remBase, textBase, wrapper, assets);
    }

    /** JS Number()처럼 숫자·숫자 글자 */
    private static Double number(JsonNode n) {
        if (n.isNumber()) return n.asDouble();
        if (n.isTextual()) {
            String t = n.asText().trim();
            if (t.length() > 30 || !DECIMAL.matcher(t).matches()) return null;
            try {
                return Double.valueOf(n.asText().trim());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }

    private static String text(JsonNode n) {
        return n.isTextual() || n.isNumber() || n.isBoolean() ? n.asText() : "";
    }

    private static ApiException fail(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, message);
    }
}
