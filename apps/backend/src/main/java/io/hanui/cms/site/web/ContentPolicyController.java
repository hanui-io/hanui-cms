package io.hanui.cms.site.web;

import io.hanui.cms.site.service.SiteService;
import java.util.Map;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** 본문 정리 규칙 (모든 역할, 임시 비밀번호 상태에서도) — 계약 GET /api/admin/content-policy */
@RestController
public class ContentPolicyController {

    private final SiteService siteService;

    public ContentPolicyController(SiteService siteService) {
        this.siteService = siteService;
    }

    @GetMapping("/api/admin/content-policy")
    public Map<String, String> contentPolicy() {
        return Map.of("style", siteService.getContentStyle());
    }
}
