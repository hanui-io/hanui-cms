package io.hanui.cms.rules;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * 본문 규칙 — 정리(html-policy)·게시 전 검사(content-check)·비교(body-compare). 규칙 코드는 TS 하나뿐이고
 * 실제 처리는 내부 Node 도우미(packages/api/src/rules/server.ts)가 한다 (decisions.md 2026-10-13).
 */
public interface ContentRules {

    /** 허용 목록으로 정리 + 우리 파일 전체 주소를 상대 주소로(existingFileIds만). style: limited·strict */
    Sanitized sanitize(String html, String style, Set<String> existingFileIds);

    /** 게시 전 검사 — uploadedFileIds에 있는 /files/{id}만 우리 파일로 본다 */
    CheckResult check(String html, Set<String> uploadedFileIds);

    @JsonIgnoreProperties(ignoreUnknown = true)
    /** fileRefs가 없으면(예전 도우미) NodeContentRules가 503으로 알린다 — 공개 판정이 조용히 깨지지 않게 */
    record Sanitized(String html, String compareKey, boolean empty, List<String> fileRefs) {}

    /** 본문 CSS 변환 (site-css.ts) — assets: 이미지 파일 이름 → 주소 */
    SiteCssResult siteCss(List<Map<String, String>> sources, double remBase, Double textBase, String wrapper, Map<String, String> assets);

    @JsonIgnoreProperties(ignoreUnknown = true)
    record SiteCssResult(String css, int rules, int rem, List<String> images, List<String> missingImages, List<String> removed, List<String> classes) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Issue(String rule, String severity, String message, List<Integer> path, String snippet) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record CheckResult(List<Issue> issues, boolean blocking, boolean empty) {}
}
