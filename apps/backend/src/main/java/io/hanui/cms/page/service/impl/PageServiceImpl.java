package io.hanui.cms.page.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.audit.service.AuditAction;
import io.hanui.cms.audit.service.AuditDtos.Target;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.common.ApiException;
import io.hanui.cms.common.Texts;
import io.hanui.cms.file.service.FileLookup;
import io.hanui.cms.page.service.PageDtos.AdminPage;
import io.hanui.cms.page.service.PageDtos.AdminPageSummary;
import io.hanui.cms.page.service.PageDtos.AttachmentRef;
import io.hanui.cms.page.service.PageDtos.Child;
import io.hanui.cms.page.service.PageDtos.PageCreateInput;
import io.hanui.cms.page.service.PageDtos.PageSaveInput;
import io.hanui.cms.page.service.PageDtos.PublicPage;
import io.hanui.cms.page.service.PagePolicy;
import io.hanui.cms.page.service.PageService;
import io.hanui.cms.page.service.PageVO;
import io.hanui.cms.post.service.PostPolicy;
import io.hanui.cms.rules.ContentRules;
import io.hanui.cms.site.service.SiteService;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 고정 페이지 — 규칙은 mock·계약 "상태 규칙"과 같다(게시글과 같은 틀 + 보호 페이지·템플릿 칸·게시일은 마지막 게시).
 * 검사 순서: 404 → 409 version-conflict → 409 상태(보호 페이지 protected-page 포함) → 400.
 * 본문 정리·게시 전 검사는 Node 도우미(트랜잭션 밖), 쓰기는 받은 version일 때만 + 변경 기록을 한 트랜잭션으로.
 */
@Service("pageService")
public class PageServiceImpl extends EgovAbstractServiceImpl implements PageService {

    private static final String NOT_FOUND = "페이지를 찾을 수 없습니다.";
    private static final Pattern FILE_REF = Pattern.compile("/files/([\\w-]+)");
    private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};
    private static final TypeReference<LinkedHashMap<String, String>> STRING_MAP = new TypeReference<>() {};
    private static final TypeReference<Map<String, Object>> OBJECT_MAP = new TypeReference<>() {};

    private final PageDAO pageDAO;
    private final SiteService siteService;
    private final ContentRules rules;
    private final FileLookup files;
    private final AuditService auditService;
    private final ObjectMapper json;
    private final TransactionTemplate tx;
    private final Path devPagesFile;
    private final io.hanui.cms.menu.service.MenuGroups menuGroups;

    public PageServiceImpl(PageDAO pageDAO, SiteService siteService, ContentRules rules, FileLookup files, AuditService auditService,
                           ObjectMapper json, PlatformTransactionManager transactionManager,
                           @Value("${hanui.dev-pages-file:../../packages/api/fixtures/dev-pages.json}") String devPagesFile,
                           io.hanui.cms.menu.service.MenuGroups menuGroups) {
        this.menuGroups = menuGroups;
        this.pageDAO = pageDAO;
        this.siteService = siteService;
        this.rules = rules;
        this.files = files;
        this.auditService = auditService;
        this.json = json;
        this.tx = new TransactionTemplate(transactionManager);
        this.devPagesFile = Path.of(devPagesFile);
    }

    // ---------------------------------------------------------------- 조회

    @Override
    public List<AdminPageSummary> listPages(String status) {
        String s = status == null || status.isBlank() ? null : status;
        if (s != null && !PostPolicy.STATUSES.contains(s)) throw ApiException.invalid(Map.of("status", "알 수 없는 상태입니다."));
        Map<String, Object> params = new HashMap<>();
        params.put("status", s);
        // 납품 때 구성한 순서(만든 순)
        List<io.hanui.cms.menu.service.MenuDtos.Group> groups = menuGroups.current();
        Set<String> paths = new java.util.HashSet<>();
        for (PageState s0 : pageStates()) paths.add(s0.path());
        return pageDAO.selectAll(params).stream()
            .map(p -> new AdminPageSummary(p.getId(), p.getPath(), p.getDraftTitle(), p.getTemplate(), p.isProtected(), p.getStatus(),
                unpublishedChanges(p), p.getVersion(), p.getUpdatedAt(), p.getUpdatedBy(), menuGroupOf(p.getPath(), groups, paths)))
            .toList();
    }

    /**
     * 페이지가 속한 메뉴 분류 — 페이지 자신이 메뉴에 연결돼 있으면 그 분류, 아니면 가장 가까운 상위 페이지의 분류
     * (business/startup은 메뉴에 없어도 사업 목록(business)의 분류). 어디에도 없으면 null (mock menuGroupOf와 같음).
     */
    static io.hanui.cms.page.service.PageDtos.MenuGroup menuGroupOf(String path, List<io.hanui.cms.menu.service.MenuDtos.Group> groups, Set<String> pagePaths) {
        String[] parts = path.split("/");
        for (int n = parts.length; n > 0; n--) {
            String candidate = String.join("/", java.util.Arrays.copyOfRange(parts, 0, n));
            if (n < parts.length && !pagePaths.contains(candidate)) continue;
            for (int i = 0; i < groups.size(); i++) {
                for (var item : groups.get(i).items()) {
                    if (!item.target().isBoard() && candidate.equals(item.target().path())) {
                        return new io.hanui.cms.page.service.PageDtos.MenuGroup(groups.get(i).id(), groups.get(i).label(), i);
                    }
                }
            }
        }
        return null;
    }

    @Override
    public List<PageState> pageStates() {
        return pageDAO.selectStates().stream().map(p -> new PageState(p.getId(), p.getPath(), p.getDraftTitle(), p.getStatus())).toList();
    }

    @Override
    public AdminPage getPage(long id) {
        return toAdmin(load(id));
    }

    @Override
    public PublicPage previewPage(long id) {
        PageVO p = load(id);
        return new PublicPage(p.getPath(), p.getDraftTitle(), p.getTemplate(), p.getDraftBody(), fields(p.getTemplate(), p.getDraftFieldsJson()),
            files.describe(ids(p.getDraftAttachmentsJson())), p.getPublishedAt() != null ? p.getPublishedAt() : p.getUpdatedAt(), children(p.getPath()));
    }

    @Override
    public PublicPage getPublic(String rawPath) {
        String path = rawPath == null ? "" : rawPath.replaceAll("^/+|/+$", "");
        PageVO p = path.isEmpty() || path.length() > PagePolicy.PATH_MAX ? null : pageDAO.selectPublic(path);
        if (p == null) throw ApiException.notFound(NOT_FOUND);
        return new PublicPage(p.getPath(), p.getPubTitle(), p.getTemplate(), p.getPubBody(), fields(p.getTemplate(), p.getPubFieldsJson()),
            files.describe(ids(p.getPubAttachmentsJson())), p.getPublishedAt(), children(p.getPath()));
    }

    private List<Child> children(String path) {
        return pageDAO.selectLiveChildren(path).stream().map(c -> new Child(c.getPath(), c.getPubTitle())).toList();
    }

    // ---------------------------------------------------------------- 추가·저장

    @Override
    public AdminPage createPage(AdminUserVO me, PageCreateInput input) {
        String path = PagePolicy.normalizePath(input.path());
        String title = Texts.trim(input.title());
        Map<String, String> errors = PagePolicy.validateCreate(path, title, input.template());
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        return tx.execute(s -> {
            PageVO p = new PageVO();
            p.setPath(path);
            p.setTemplate(input.template());
            p.setProtected(false);
            p.setUpdatedBy(me.getName());
            p.setDraftTitle(title);
            p.setDraftBody("");
            p.setDraftCompare("");
            p.setDraftFieldsJson("{}");
            p.setDraftFileRefsJson("[]");
            if (pageDAO.insertPage(p) == 0) throw duplicate(path);
            PageVO created = pageDAO.selectById(p.getId());
            auditService.success(AuditAction.PAGE_CREATE, target(created), "주소: /" + created.getPath());
            return toAdmin(created);
        });
    }

    /** 같은 주소(휴지통 포함)가 있으면 409 duplicate — 휴지통이면 복원 안내 */
    private ApiException duplicate(String path) {
        PageVO existing = pageDAO.selectByPath(path);
        String message = existing != null && "trashed".equals(existing.getStatus())
            ? "휴지통에 같은 주소의 페이지가 있습니다. 복원하거나 다른 주소를 쓰세요." : "이미 있는 주소입니다.";
        return new ApiException(HttpStatus.CONFLICT, message, "duplicate", Map.of("path", message));
    }

    @Override
    public AdminPage savePage(AdminUserVO me, long id, PageSaveInput input) {
        PageVO page = load(id);
        checkVersion(page, input.version());
        if ("trashed".equals(page.getStatus())) throw invalidState("휴지통의 페이지는 복원한 뒤 수정할 수 있습니다.");
        String title = Texts.trim(input.title());
        String body = input.bodyHtml() == null ? "" : input.bodyHtml();
        Map<String, String> fields = PagePolicy.fieldsFor(page.getTemplate(), input.fields());
        Map<String, String> errors = new HashMap<>(PagePolicy.validate(title, fields, page.getTemplate(), false, false));
        errors.putAll(PagePolicy.validateTypes(page.getTemplate(), input.fields()));
        if (body.length() > PostPolicy.BODY_MAX) errors.put("body", "본문은 1MB 이하로 입력하세요.");
        List<String> attachmentIds = new ArrayList<>();
        if (input.attachments() != null) for (AttachmentRef a : input.attachments()) attachmentIds.add(a == null || a.id() == null ? "" : a.id());
        if (attachmentIds.size() > PostPolicy.ATTACHMENTS_MAX) {
            errors.put("attachments", "첨부파일은 " + PostPolicy.ATTACHMENTS_MAX + "개까지 등록할 수 있습니다.");
        } else if (!files.existing(attachmentIds).containsAll(attachmentIds)) {
            errors.put("attachments", "업로드되지 않은 첨부파일이 있습니다. 다시 첨부하세요.");
        }
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        ContentRules.Sanitized clean = rules.sanitize(body, siteService.getContentStyle(), files.existing(fileRefs(body)));
        if (clean.html().length() > PostPolicy.BODY_MAX) throw ApiException.invalid(Map.of("body", "본문은 1MB 이하로 입력하세요. (정리 후 길이 기준)"));
        if (clean.fileRefs().size() > PostPolicy.FILE_REFS_MAX) {
            throw ApiException.invalid(Map.of("body", "본문에 넣은 파일(이미지·링크)은 " + PostPolicy.FILE_REFS_MAX + "개까지입니다."));
        }
        Set<String> existingRefs = files.existing(clean.fileRefs());
        List<String> refs = clean.fileRefs().stream().filter(existingRefs::contains).toList();
        return tx.execute(s -> {
            PageVO p = new PageVO();
            p.setId(id);
            p.setVersion(page.getVersion());
            p.setUpdatedBy(me.getName());
            p.setDraftTitle(title);
            p.setDraftBody(clean.html());
            p.setDraftCompare(clean.compareKey());
            p.setDraftAttachmentsJson(write(attachmentIds));
            p.setDraftFieldsJson(write(fields));
            p.setDraftFileRefsJson(write(refs));
            if (pageDAO.updateDraft(p) == 0) throw afterRace(id);
            PageVO saved = pageDAO.selectById(id);
            auditService.success(AuditAction.PAGE_SAVE, target(saved), null);
            return toAdmin(saved);
        });
    }

    // ---------------------------------------------------------------- 상태 바꾸기

    @Override
    public AdminPage changeStatus(AdminUserVO me, long id, String action, Integer version) {
        PageVO page = load(id);
        if (!List.of("publish", "unpublish", "trash", "restore").contains(action)) throw ApiException.notFound("Not Found");
        checkVersion(page, version);
        String status = page.getStatus();
        Map<String, Object> params = new HashMap<>();
        params.put("id", id);
        params.put("version", page.getVersion());
        params.put("updatedBy", me.getName());
        if (("unpublish".equals(action) || "trash".equals(action)) && page.isProtected()) {
            throw ApiException.conflict("protected-page", "보호 페이지는 게시 중단하거나 휴지통으로 옮길 수 없습니다. 내용을 수정해 다시 게시하세요.");
        }
        AuditAction audit;
        switch (action) {
            case "publish" -> {
                if ("trashed".equals(status)) throw invalidState("휴지통의 페이지는 게시할 수 없습니다.");
                checkBeforePublish(page);
                audit = AuditAction.PAGE_PUBLISH;
            }
            case "unpublish" -> {
                if (!"published".equals(status)) throw invalidState("게시 중인 페이지만 게시 중단할 수 있습니다.");
                params.put("from", status);
                params.put("status", "unpublished");
                audit = AuditAction.PAGE_UNPUBLISH;
            }
            case "trash" -> {
                if ("trashed".equals(status)) throw invalidState("이미 휴지통에 있는 페이지입니다.");
                params.put("from", status);
                params.put("status", "trashed");
                audit = AuditAction.PAGE_TRASH;
            }
            default -> {
                if (!"trashed".equals(status)) throw invalidState("휴지통의 페이지만 복원할 수 있습니다.");
                params.put("from", status);
                params.put("status", "draft");
                audit = AuditAction.PAGE_RESTORE;
            }
        }
        AuditAction done = audit;
        return tx.execute(s -> {
            int rows = "publish".equals(action) ? pageDAO.publish(params) : pageDAO.updateStatus(params);
            if (rows == 0) throw afterRace(id);
            PageVO changed = pageDAO.selectById(id);
            auditService.success(done, target(changed), null);
            return toAdmin(changed);
        });
    }

    private void checkBeforePublish(PageVO page) {
        ContentRules.CheckResult check = rules.check(page.getDraftBody(), files.existing(fileRefs(page.getDraftBody())));
        Map<String, String> errors = PagePolicy.validate(page.getDraftTitle(), fields(page.getTemplate(), page.getDraftFieldsJson()), page.getTemplate(), true, check.empty());
        if (!errors.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "게시하려면 입력 내용을 확인하세요.", null, errors);
        if (check.blocking()) {
            long count = check.issues().stream().filter(i -> "error".equals(i.severity())).count();
            throw new ApiException(HttpStatus.BAD_REQUEST, "게시 전 검사에서 고칠 항목이 있습니다.", null,
                Map.of("body", "본문 검사 오류 " + count + "건을 고친 뒤 게시하세요.")).issues(check.issues());
        }
    }

    // ---------------------------------------------------------------- 개발용 시작 페이지

    @Override
    public void bootstrapIfEmpty(boolean devData) {
        if (!devData || pageDAO.countAll() > 0) return;
        JsonNode seed;
        try {
            seed = json.readTree(Files.readString(devPagesFile)).path("cases");
        } catch (IOException e) {
            egovLogger.warn("개발용 시작 페이지 파일(hanui.dev-pages-file)을 읽지 못해 건너뜁니다.");
            return;
        }
        // 모두 먼저 확인·정리한 뒤 한 트랜잭션으로 넣는다 — 중간에 실패해 일부만 남지 않게
        List<PageVO> pages = new ArrayList<>();
        List<Boolean> publish = new ArrayList<>();
        for (JsonNode s : seed) {
            String template = s.path("template").asText("");
            String path = s.path("path").asText("");
            if (!PagePolicy.TEMPLATES.containsKey(template) || path.isEmpty() || !s.hasNonNull("title") || !s.hasNonNull("html")) {
                egovLogger.warn("개발용 시작 페이지 파일의 모양이 맞지 않아 건너뜁니다.");
                return;
            }
            Map<String, Object> rawFields = s.has("fields") ? json.convertValue(s.get("fields"), OBJECT_MAP) : Map.of();
            ContentRules.Sanitized clean = rules.sanitize(s.get("html").asText(), siteService.getContentStyle(), Set.of());
            PageVO p = new PageVO();
            p.setPath(path);
            p.setTemplate(template);
            p.setProtected(s.path("protected").asBoolean(false));
            p.setUpdatedBy("김관리");
            p.setDraftTitle(s.get("title").asText());
            p.setDraftBody(clean.html());
            p.setDraftCompare(clean.compareKey());
            p.setDraftFieldsJson(write(PagePolicy.fieldsFor(template, rawFields)));
            p.setDraftFileRefsJson("[]");
            pages.add(p);
            publish.add(!s.path("draftOnly").asBoolean(false));
        }
        tx.executeWithoutResult(st -> {
            for (int i = 0; i < pages.size(); i++) {
                PageVO p = pages.get(i);
                if (pageDAO.insertPage(p) == 1 && publish.get(i) && pageDAO.publish(Map.of("id", p.getId(), "version", 1, "updatedBy", "김관리")) != 1) {
                    throw new IllegalStateException("개발용 시작 페이지를 게시하지 못했습니다");
                }
            }
        });
        egovLogger.warn("예시 시작 페이지 {}개를 만들었습니다 (hanui.sample-content=true).", pages.size());
    }

    // ----------------------------------------------------------------

    private PageVO load(long id) {
        PageVO p = pageDAO.selectById(id);
        if (p == null) throw ApiException.notFound(NOT_FOUND);
        return p;
    }

    private static void checkVersion(PageVO page, Integer version) {
        if (version == null) throw ApiException.invalid(Map.of("version", "버전이 없습니다. 새로고침한 뒤 다시 하세요."));
        if (version != page.getVersion()) throw versionConflict();
    }

    private ApiException afterRace(long id) {
        PageVO now = pageDAO.selectById(id);
        if (now == null) return ApiException.notFound(NOT_FOUND);
        return versionConflict();
    }

    private static ApiException versionConflict() {
        return ApiException.conflict("version-conflict", "다른 사용자가 먼저 이 페이지를 저장했습니다. 내 입력은 그대로 두었으니 최신 내용을 확인한 뒤 다시 저장하세요.");
    }

    private static ApiException invalidState(String message) {
        return ApiException.conflict("invalid-state", message);
    }

    private static boolean unpublishedChanges(PageVO p) {
        return "published".equals(p.getStatus()) && p.getPubTitle() != null
            && (p.isBodyChanged() || p.isAttachmentsChanged() || p.isFieldsChanged() || !Objects.equals(p.getDraftTitle(), p.getPubTitle()));
    }

    private AdminPage toAdmin(PageVO p) {
        return new AdminPage(p.getId(), p.getPath(), p.getTemplate(), p.isProtected(), p.getDraftTitle(), p.getDraftBody(),
            files.describe(ids(p.getDraftAttachmentsJson())), fields(p.getTemplate(), p.getDraftFieldsJson()), p.getStatus(), unpublishedChanges(p),
            p.getVersion(), p.getUpdatedAt(), p.getUpdatedBy(), p.getPublishedAt());
    }

    private static Target target(PageVO p) {
        return new Target("page", String.valueOf(p.getId()), "페이지 #" + p.getId() + " \"" + p.getDraftTitle() + "\"");
    }

    private static Set<String> fileRefs(String html) {
        Set<String> found = new LinkedHashSet<>();
        Matcher m = FILE_REF.matcher(html == null ? "" : html);
        while (m.find() && found.size() < 500) found.add(m.group(1));
        return found;
    }

    private List<String> ids(String raw) {
        try {
            return raw == null ? List.of() : json.readValue(raw, STRING_LIST);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("첨부 값을 읽지 못했습니다", e);
        }
    }

    /** 저장된 칸 값을 템플릿 정의 순서로 (jsonb는 키 순서를 바꿔 저장한다) */
    private Map<String, String> fields(String template, String raw) {
        try {
            return raw == null ? Map.of() : PagePolicy.fieldsFor(template, json.readValue(raw, STRING_MAP));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("페이지 칸 값을 읽지 못했습니다", e);
        }
    }

    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
