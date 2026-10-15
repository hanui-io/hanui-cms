package io.hanui.cms.site.web;

import com.fasterxml.jackson.databind.JsonNode;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.auth.Roles;
import io.hanui.cms.site.service.AdminSiteSettings;
import io.hanui.cms.site.service.SiteService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 사이트 설정 (기관 관리자) — 계약 /api/admin/settings */
@RestController
public class SettingsController {

    private static final String ADMIN_ONLY = "사이트 설정 권한이 없습니다.";

    private final SiteService siteService;

    public SettingsController(SiteService siteService) {
        this.siteService = siteService;
    }

    @GetMapping("/api/admin/settings")
    public AdminSiteSettings get(@AuthenticationPrincipal AdminUserVO me) {
        Roles.requireAdmin(me, ADMIN_ONLY);
        return siteService.getAdminSettings();
    }

    @PutMapping("/api/admin/settings")
    public AdminSiteSettings save(@AuthenticationPrincipal AdminUserVO me, @RequestBody(required = false) JsonNode body) {
        Roles.requireAdmin(me, ADMIN_ONLY);
        return siteService.saveSettings(me, body);
    }
}
