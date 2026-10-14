package io.hanui.cms.menu.service;

import com.fasterxml.jackson.databind.JsonNode;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.menu.service.MenuDtos.AdminMenu;
import io.hanui.cms.menu.service.MenuDtos.PublicMenuNode;
import java.util.List;

/** 메뉴 — 계약 /api/admin/menu · /api/public/menu */
public interface MenuService {

    AdminMenu getMenu();

    AdminMenu saveMenu(AdminUserVO me, JsonNode groups, Integer version);

    List<PublicMenuNode> publicMenu();

    /** 개발용 시작 메뉴 (hanui.dev-accounts=true이고 메뉴가 처음 상태일 때) */
    void bootstrapIfEmpty(boolean devData);
}
