package io.hanui.cms.menu.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.menu.service.MenuDtos.Group;
import io.hanui.cms.menu.service.MenuGroups;
import java.util.List;
import org.springframework.stereotype.Component;

/** 저장된 메뉴 분류 읽기 — 페이지 서비스가 menuGroup을 계산할 때 쓴다(메뉴 서비스와 서로 의존하지 않게) */
@Component
public class MenuStore implements MenuGroups {

    private static final TypeReference<List<Group>> GROUPS = new TypeReference<>() {};

    private final MenuDAO menuDAO;
    private final ObjectMapper json;

    public MenuStore(MenuDAO menuDAO, ObjectMapper json) {
        this.menuDAO = menuDAO;
        this.json = json;
    }

    @Override
    public List<Group> current() {
        var menu = menuDAO.selectMenu();
        return menu == null ? List.of() : parse(menu.getGroupsJson()); // 메뉴 행이 없으면(설치 오류) 빈 메뉴
    }

    List<Group> parse(String raw) {
        try {
            return raw == null ? List.of() : json.readValue(raw, GROUPS);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("메뉴 값을 읽지 못했습니다", e);
        }
    }
}
