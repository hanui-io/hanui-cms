package io.hanui.cms.sitecss.service;

import com.fasterxml.jackson.databind.JsonNode;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.sitecss.service.SiteCssDtos.AdminSiteCss;

/** 사이트 본문 CSS — 계약 /api/admin/site-css* · /api/public/site-css */
public interface SiteCssService {

    AdminSiteCss get();

    AdminSiteCss save(AdminUserVO me, JsonNode body);

    AdminSiteCss restore(AdminUserVO me, JsonNode body);

    /** 공개 CSS — 지금 버전과 변환 결과 */
    PublicCss publicCss();

    /** 공개 사이트 정보의 siteCssUrl — 올린 CSS가 없으면 null */
    String publicUrl();

    record PublicCss(int version, String css) {}
}
