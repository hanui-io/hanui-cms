package io.hanui.cms.board.service;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Pattern;

/**
 * 게시판 입력 규칙 — packages/api/src/board-validation.ts와 같은 규칙·문구 (BoardPolicyTest가 fixtures/board-validation.json으로 비교). 글자 수는 JS length와 같게 String.length().
 * 오류 키: key·name·listSize·categories
 */
public final class BoardPolicy {

    public static final Pattern KEY_PATTERN = Pattern.compile("^[a-z][a-z0-9-]{1,29}$");
    public static final List<Integer> LIST_SIZES = List.of(10, 15, 20, 30);

    private BoardPolicy() {}

    /** 분류: 앞뒤 공백을 지우고 빈 값은 뺀다 (mock toBoardInput과 같음) */
    public static List<String> normalizeCategories(List<String> raw) {
        if (raw == null) return List.of();
        return raw.stream().filter(Objects::nonNull).map(io.hanui.cms.common.Texts::trim).filter(c -> !c.isEmpty()).toList();
    }

    public static Map<String, String> validate(String key, String name, Integer listSize, List<String> categories, boolean checkKey) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (checkKey) {
            String k = io.hanui.cms.common.Texts.trim(key);
            if (k.isEmpty()) errors.put("key", "게시판 주소를 입력하세요.");
            else if (!KEY_PATTERN.matcher(k).matches()) errors.put("key", "영문 소문자로 시작하고 영문 소문자·숫자·하이픈(-)만 2~30자로 입력하세요.");
        }
        String n = io.hanui.cms.common.Texts.trim(name);
        if (n.isEmpty()) errors.put("name", "게시판 이름을 입력하세요.");
        else if (n.length() > 30) errors.put("name", "게시판 이름은 30자 이하로 입력하세요.");
        if (listSize == null || !LIST_SIZES.contains(listSize)) errors.put("listSize", "목록 수를 선택하세요.");
        List<String> cats = categories == null ? List.of() : categories;
        if (cats.stream().anyMatch(c -> c.length() > 20)) errors.put("categories", "분류 이름은 20자 이하로 입력하세요.");
        else if (new HashSet<>(cats).size() != cats.size()) errors.put("categories", "같은 분류가 중복되었습니다.");
        else if (cats.size() > 50) errors.put("categories", "분류는 50개까지 만들 수 있습니다.");
        return errors;
    }
}
