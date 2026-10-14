package io.hanui.cms.post.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 게시글 입력 규칙 — packages/api/src/post-validation.ts validatePost와 같은 규칙·문구.
 * draft(초안 저장): 제목·분류만, publish(게시): 본문도 필수(본문이 비었는지는 Node 도우미가 isEmptyBody로 판정).
 */
public final class PostPolicy {

    public static final int TITLE_MAX = 200;
    public static final int BODY_MAX = 1_048_576;
    public static final int ATTACHMENTS_MAX = 10;
    public static final int QUERY_MAX = 100;
    /** 본문 한 개가 쓰는 파일(img src·a href) 수 상한 */
    public static final int FILE_REFS_MAX = 500;
    public static final List<String> STATUSES = List.of("draft", "published", "unpublished", "trashed");

    private PostPolicy() {}

    public static Map<String, String> validate(String title, String category, List<String> boardCategories, boolean publish, boolean emptyBody) {
        Map<String, String> errors = new LinkedHashMap<>();
        String t = io.hanui.cms.common.Texts.trim(title);
        if (t.isEmpty()) errors.put("title", "제목을 입력하세요.");
        else if (t.length() > TITLE_MAX) errors.put("title", "제목은 " + TITLE_MAX + "자 이하로 입력하세요.");
        if (category != null && !boardCategories.contains(category)) errors.put("category", "분류를 다시 선택하세요.");
        if (publish && emptyBody) errors.put("body", "본문을 입력하세요.");
        return errors;
    }

    /** 요청의 category: ""·null은 없음 (계약 "빈 값") */
    public static String category(String raw) {
        return raw == null || raw.isEmpty() ? null : raw;
    }
}
