package io.hanui.cms.sitecss.web;

import com.fasterxml.jackson.databind.JsonNode;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.auth.Roles;
import io.hanui.cms.sitecss.service.SiteCssDtos.AdminSiteCss;
import io.hanui.cms.sitecss.service.SiteCssService;
import io.hanui.cms.sitecss.service.SiteCssService.PublicCss;
import java.nio.charset.StandardCharsets;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 본문 CSS — 상태·올리기·되돌리기는 기관 관리자, 공개 CSS는 누구나(text/css, 주소의 v가 지금 버전이면 오래 캐시) */
@RestController
public class SiteCssController {

    private static final String ADMIN_ONLY = "본문 CSS를 바꿀 권한이 없습니다.";

    private final SiteCssService siteCssService;

    public SiteCssController(SiteCssService siteCssService) {
        this.siteCssService = siteCssService;
    }

    @GetMapping("/api/admin/site-css")
    public AdminSiteCss get(@AuthenticationPrincipal AdminUserVO me) {
        Roles.requireAdmin(me, ADMIN_ONLY);
        return siteCssService.get();
    }

    @PutMapping("/api/admin/site-css")
    public AdminSiteCss save(@AuthenticationPrincipal AdminUserVO me, @RequestBody(required = false) JsonNode body) {
        Roles.requireAdmin(me, ADMIN_ONLY);
        return siteCssService.save(me, body);
    }

    @PostMapping("/api/admin/site-css/restore")
    public AdminSiteCss restore(@AuthenticationPrincipal AdminUserVO me, @RequestBody(required = false) JsonNode body) {
        Roles.requireAdmin(me, ADMIN_ONLY);
        return siteCssService.restore(me, body);
    }

    @GetMapping("/api/public/site-css")
    public ResponseEntity<String> publicCss(@RequestParam(required = false) String v) {
        PublicCss css = siteCssService.publicCss();
        boolean current = String.valueOf(css.version()).equals(v);
        return ResponseEntity.ok()
            .contentType(new MediaType("text", "css", StandardCharsets.UTF_8))
            // 주소에 버전이 있으므로 오래 두어도 된다 (새로 올리면 주소가 바뀜)
            .cacheControl(current ? CacheControl.maxAge(365, java.util.concurrent.TimeUnit.DAYS).cachePublic().immutable() : CacheControl.noCache())
            .header("X-Content-Type-Options", "nosniff")
            .body(css.css());
    }
}
