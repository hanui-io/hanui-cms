package io.hanui.cms.site.service;

/** 사이트 설정 (계약 M09 사이트 설정 · P 공개 기관 정보) */
public interface SiteService {

    /** 공개 기관 정보 — 계약 "공개 화면 값 만들기" 규칙으로 만든다 */
    PublicSite getPublicSite();

    /** 본문 인라인 style 정책 (limited·strict) — 계약 GET /api/admin/content-policy */
    String getContentStyle();

    /** 비밀번호 변경 주기 (사이트 설정) */
    PasswordPolicy getPasswordPolicy();
}
