package io.hanui.cms.menu.web;

import com.fasterxml.jackson.databind.JsonNode;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.auth.Roles;
import io.hanui.cms.menu.service.MenuDtos.AdminMenu;
import io.hanui.cms.menu.service.MenuDtos.PublicMenuNode;
import io.hanui.cms.menu.service.MenuService;
import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 메뉴 — 설정·저장은 기관 관리자, 공개 메뉴는 누구나 */
@RestController
public class MenuController {

    private static final String ADMIN_ONLY = "메뉴 설정 권한이 없습니다.";

    private final MenuService menuService;

    public MenuController(MenuService menuService) {
        this.menuService = menuService;
    }

    @GetMapping("/api/admin/menu")
    public AdminMenu get(@AuthenticationPrincipal AdminUserVO me) {
        Roles.requireAdmin(me, ADMIN_ONLY);
        return menuService.getMenu();
    }

    @PutMapping("/api/admin/menu")
    public AdminMenu save(@AuthenticationPrincipal AdminUserVO me, @RequestBody(required = false) MenuSaveInput body) {
        Roles.requireAdmin(me, ADMIN_ONLY);
        return menuService.saveMenu(me, body == null ? null : body.groups(), body == null ? null : body.version());
    }

    /** 저장 요청 — version은 다른 저장 요청처럼 숫자·숫자 글자 모두 받는다, groups는 정리기가 모양을 확인 */
    public record MenuSaveInput(JsonNode groups, Integer version) {}

    @GetMapping("/api/public/menu")
    public List<PublicMenuNode> publicMenu() {
        return menuService.publicMenu();
    }
}
