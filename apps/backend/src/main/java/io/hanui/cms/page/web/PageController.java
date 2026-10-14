package io.hanui.cms.page.web;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.auth.Roles;
import io.hanui.cms.page.service.PageDtos.AdminPage;
import io.hanui.cms.page.service.PageDtos.AdminPageSummary;
import io.hanui.cms.page.service.PageDtos.PageCreateInput;
import io.hanui.cms.page.service.PageDtos.PageSaveInput;
import io.hanui.cms.page.service.PageDtos.PublicPage;
import io.hanui.cms.page.service.PageDtos.VersionInput;
import io.hanui.cms.page.service.PageService;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 고정 페이지 — 내용 편집·게시는 모든 역할, 페이지 추가는 기관 관리자(사이트 구조 변경). 공개는 게시본만 */
@RestController
public class PageController {

    private final PageService pageService;

    public PageController(PageService pageService) {
        this.pageService = pageService;
    }

    @GetMapping("/api/admin/pages")
    public List<AdminPageSummary> list(@RequestParam(required = false) String status) {
        return pageService.listPages(status);
    }

    @PostMapping("/api/admin/pages")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminPage create(@AuthenticationPrincipal AdminUserVO me, @RequestBody PageCreateInput body) {
        Roles.requireAdmin(me, "페이지 추가 권한이 없습니다.");
        return pageService.createPage(me, body);
    }

    @GetMapping("/api/admin/pages/{id:\\d+}")
    public AdminPage get(@PathVariable long id) {
        return pageService.getPage(id);
    }

    @PutMapping("/api/admin/pages/{id:\\d+}")
    public AdminPage save(@AuthenticationPrincipal AdminUserVO me, @PathVariable long id, @RequestBody PageSaveInput body) {
        return pageService.savePage(me, id, body);
    }

    @GetMapping("/api/admin/pages/{id:\\d+}/preview")
    public PublicPage preview(@PathVariable long id) {
        return pageService.previewPage(id);
    }

    @PostMapping("/api/admin/pages/{id:\\d+}/{action:publish|unpublish|trash|restore}")
    public AdminPage changeStatus(@AuthenticationPrincipal AdminUserVO me, @PathVariable long id, @PathVariable String action,
                                  @RequestBody(required = false) VersionInput body) {
        return pageService.changeStatus(me, id, action, body == null ? null : body.version());
    }

    @GetMapping("/api/public/pages")
    public PublicPage getPublic(@RequestParam(required = false) String path) {
        return pageService.getPublic(path);
    }
}
