package io.hanui.cms.page.service;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.page.service.PageDtos.AdminPage;
import io.hanui.cms.page.service.PageDtos.AdminPageSummary;
import io.hanui.cms.page.service.PageDtos.PageCreateInput;
import io.hanui.cms.page.service.PageDtos.PageSaveInput;
import io.hanui.cms.page.service.PageDtos.PublicPage;
import java.util.List;

/** 고정 페이지 — 계약 /api/admin/pages* · /api/public/pages, 상태 규칙 표(보호 페이지 포함) */
public interface PageService {

    List<AdminPageSummary> listPages(String status);

    AdminPage getPage(long id);

    PublicPage previewPage(long id);

    AdminPage createPage(AdminUserVO me, PageCreateInput input);

    AdminPage savePage(AdminUserVO me, long id, PageSaveInput input);

    AdminPage changeStatus(AdminUserVO me, long id, String action, Integer version);

    PublicPage getPublic(String path);

    /** 모든 페이지(휴지통 포함)의 주소·편집본 제목·상태 — 메뉴 연결 대상 확인용 */
    List<PageState> pageStates();

    record PageState(long id, String path, String title, String status) {}

    /** 개발용 시작 페이지 (hanui.dev-accounts=true이고 페이지가 없을 때) */
    void bootstrapIfEmpty(boolean devData);
}
