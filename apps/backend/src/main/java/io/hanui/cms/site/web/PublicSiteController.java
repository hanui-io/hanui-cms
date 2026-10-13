package io.hanui.cms.site.web;

import io.hanui.cms.site.service.PublicSite;
import io.hanui.cms.site.service.SiteService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** 공개 기관 정보 — 계약 GET /api/public/site (getPublicSite) */
@RestController
public class PublicSiteController {

    private final SiteService siteService;

    public PublicSiteController(SiteService siteService) {
        this.siteService = siteService;
    }

    @GetMapping("/api/public/site")
    public PublicSite getPublicSite() {
        return siteService.getPublicSite();
    }
}
