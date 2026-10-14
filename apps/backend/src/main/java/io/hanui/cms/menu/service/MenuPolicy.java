package io.hanui.cms.menu.service;

import com.fasterxml.jackson.databind.JsonNode;
import io.hanui.cms.common.Texts;
import io.hanui.cms.menu.service.MenuDtos.Group;
import io.hanui.cms.menu.service.MenuDtos.Item;
import io.hanui.cms.menu.service.MenuDtos.Target;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * 메뉴 규칙 — packages/api/src/menu-validation.ts와 같은 규칙·문구 (MenuPolicyTest가 fixtures/menu-validation.json으로 비교).
 * 오류 키: group-{i}(분류 이름), item-{i}-{j}(항목 이름), groups(분류 개수).
 */
public final class MenuPolicy {

    public static final int LABEL_MAX = 20;
    public static final int GROUPS_MAX = 7;
    private static final Pattern ID = Pattern.compile("^[\\w-]{1,40}$");

    private MenuPolicy() {}

    /**
     * 요청 본문의 분류 목록을 정리 — 이름 앞뒤 공백, visible은 false가 아니면 true, 대상은 board(key)·page(path) (mock 저장과 같음).
     * 분류·항목 id는 형식이 이상하거나 겹치면 새로 붙인다(계약: 분류 id).
     */
    public static List<Group> normalize(JsonNode groups) {
        List<Group> result = new ArrayList<>();
        Set<String> groupIds = new HashSet<>();
        Set<String> itemIds = new HashSet<>();
        for (JsonNode g : groups) {
            List<Item> items = new ArrayList<>();
            JsonNode rawItems = g.path("items");
            for (JsonNode i : rawItems.isArray() ? rawItems : com.fasterxml.jackson.databind.node.MissingNode.getInstance()) {
                JsonNode t = i.path("target");
                Target target = "board".equals(t.path("kind").asText()) ? Target.board(text(t.path("key"))) : Target.page(text(t.path("path")));
                items.add(new Item(id(i.path("id"), "i-", itemIds), Texts.trim(text(i.path("label"))), !isFalse(i.path("visible")), target));
            }
            result.add(new Group(id(g.path("id"), "g-", groupIds), Texts.trim(text(g.path("label"))), !isFalse(g.path("visible")), items));
        }
        return result;
    }

    public static Map<String, String> validate(List<Group> groups) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (groups.size() > GROUPS_MAX) errors.put("groups", "분류는 " + GROUPS_MAX + "개까지 만들 수 있습니다(주메뉴 한 줄).");
        for (int i = 0; i < groups.size(); i++) {
            String ge = label(groups.get(i).label(), "분류");
            if (ge != null) errors.put("group-" + i, ge);
            List<Item> items = groups.get(i).items();
            for (int j = 0; j < items.size(); j++) {
                String ie = label(items.get(j).label(), "항목");
                if (ie != null) errors.put("item-" + i + "-" + j, ie);
            }
        }
        return errors;
    }

    private static String label(String value, String what) {
        String text = Texts.trim(value);
        if (text.isEmpty()) return what + " 이름을 입력하세요.";
        if (text.length() > LABEL_MAX) return what + " 이름은 " + LABEL_MAX + "자 이하로 입력하세요.";
        return null;
    }

    private static String id(JsonNode raw, String prefix, Set<String> used) {
        String id = raw.isTextual() || raw.isNumber() ? raw.asText() : "";
        if (!ID.matcher(id).matches() || used.contains(id)) id = prefix + UUID.randomUUID().toString().substring(0, 8);
        used.add(id);
        return id;
    }

    private static String text(JsonNode n) {
        return n.isTextual() || n.isNumber() || n.isBoolean() ? n.asText() : "";
    }

    private static boolean isFalse(JsonNode n) {
        return n.isBoolean() && !n.asBoolean();
    }
}
