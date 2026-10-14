package io.hanui.cms.menu.service;

import io.hanui.cms.menu.service.MenuDtos.Group;
import java.util.List;

/** 지금 메뉴의 분류 (페이지 목록의 menuGroup 계산 등 — 메뉴 서비스 없이 읽기만) */
public interface MenuGroups {

    List<Group> current();
}
