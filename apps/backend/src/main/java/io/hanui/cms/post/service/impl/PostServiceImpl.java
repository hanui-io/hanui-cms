package io.hanui.cms.post.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.audit.service.AuditAction;
import io.hanui.cms.audit.service.AuditDtos.Target;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.board.service.BoardDtos.AdminBoard;
import io.hanui.cms.board.service.BoardService;
import io.hanui.cms.common.ApiException;
import io.hanui.cms.common.Texts;
import io.hanui.cms.file.service.FileLookup;
import io.hanui.cms.post.service.PostDtos.AdminPost;
import io.hanui.cms.post.service.PostDtos.AdminPostSummary;
import io.hanui.cms.post.service.PostDtos.AdminQuery;
import io.hanui.cms.post.service.PostDtos.AdminRecentPost;
import io.hanui.cms.post.service.PostDtos.AttachmentRef;
import io.hanui.cms.post.service.PostDtos.PageResult;
import io.hanui.cms.post.service.PostDtos.PostInput;
import io.hanui.cms.post.service.PostDtos.PublicPostDetail;
import io.hanui.cms.post.service.PostDtos.PublicPostSummary;
import io.hanui.cms.post.service.PostDtos.PublicQuery;
import io.hanui.cms.post.service.PostPolicy;
import io.hanui.cms.post.service.PostService;
import io.hanui.cms.post.service.PostVO;
import io.hanui.cms.rules.ContentRules;
import io.hanui.cms.site.service.SiteService;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 게시글 — 규칙은 mock·계약 "상태 규칙"과 같다. 검사 순서: 404 → 409 version-conflict → 409 상태 → 400.
 * 본문 정리·게시 전 검사는 Node 도우미(ContentRules)에 맡기고, 도우미 호출은 DB 트랜잭션 밖에서 한다(느린 호출이 연결을 잡지 않게).
 * 쓰기는 받은 version일 때만(WHERE version) + 변경 기록을 한 트랜잭션으로.
 */
@Service("postService")
public class PostServiceImpl extends EgovAbstractServiceImpl implements PostService {

    private static final String NOT_FOUND = "게시글을 찾을 수 없습니다.";
    private static final String BOARD_NOT_FOUND = "게시판을 찾을 수 없습니다.";
    private static final Pattern FILE_REF = Pattern.compile("/files/([\\w-]+)");
    private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};

    private final PostDAO postDAO;
    private final BoardService boardService;
    private final SiteService siteService;
    private final ContentRules rules;
    private final FileLookup files;
    private final AuditService auditService;
    private final ObjectMapper json;
    private final TransactionTemplate tx;

    public PostServiceImpl(PostDAO postDAO, BoardService boardService, SiteService siteService, ContentRules rules, FileLookup files,
                           AuditService auditService, ObjectMapper json, PlatformTransactionManager transactionManager) {
        this.postDAO = postDAO;
        this.boardService = boardService;
        this.siteService = siteService;
        this.rules = rules;
        this.files = files;
        this.auditService = auditService;
        this.json = json;
        this.tx = new TransactionTemplate(transactionManager);
    }

    // ---------------------------------------------------------------- 관리자 조회

    @Override
    public PageResult<AdminPostSummary> listPosts(AdminQuery q) {
        Map<String, String> errors = new HashMap<>();
        String status = blankToNull(q.status());
        if (status != null && !PostPolicy.STATUSES.contains(status)) errors.put("status", "알 수 없는 상태입니다.");
        String query = blankToNull(Texts.trim(q.q()));
        if (query != null && query.length() > PostPolicy.QUERY_MAX) errors.put("q", "검색어는 100자 이하로 입력하세요.");
        if (!errors.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, errors.containsKey("q") ? errors.get("q") : "입력 내용을 확인하세요.", null, errors);
        int page = Math.max(1, q.page());
        int size = Math.min(50, Math.max(1, q.size()));
        Map<String, Object> params = new HashMap<>();
        params.put("board", blankToNull(q.board()));
        params.put("status", status);
        params.put("q", query);
        long total = postDAO.countAdmin(params);
        params.put("size", size);
        params.put("offset", (long) (page - 1) * size);
        List<AdminPostSummary> items = postDAO.selectAdmin(params).stream()
            .map(p -> new AdminPostSummary(p.getId(), p.getBoardKey(), p.getDraftTitle(), p.getDraftCategory(), p.isDraftPinned(), p.getStatus(),
                unpublishedChanges(p), p.getVersion(), p.getUpdatedAt(), p.getUpdatedBy()))
            .toList();
        return new PageResult<>(items, page, size, total, pages(total, size));
    }

    @Override
    public List<AdminRecentPost> recentPosts() {
        return postDAO.selectRecent().stream()
            .map(p -> new AdminRecentPost(p.getId(), p.getBoardKey(), p.getBoardName(), p.getDraftTitle(), p.getStatus(), p.getUpdatedAt()))
            .toList();
    }

    @Override
    public AdminPost getPost(long id) {
        return toAdmin(load(id));
    }

    @Override
    public PublicPostDetail previewPost(long id) {
        PostVO p = load(id);
        return new PublicPostDetail(p.getId(), p.getDraftTitle(), p.getPublishedAt() != null ? p.getPublishedAt() : p.getUpdatedAt(),
            p.getDraftBody(), files.describe(ids(p.getDraftAttachmentsJson())), p.getDraftCategory());
    }

    // ---------------------------------------------------------------- 작성·저장

    @Override
    public AdminPost createPost(AdminUserVO me, PostInput input) {
        AdminBoard board = boardService.findBoard(input.boardKey());
        if (board == null) throw ApiException.invalid(Map.of("boardKey", "게시판을 선택하세요."));
        Content c = prepare(input, board.categories());
        return tx.execute(status -> {
            PostVO p = new PostVO();
            p.setBoardKey(board.key());
            p.setUpdatedBy(me.getName());
            c.apply(p, json);
            if (postDAO.insertPost(p) != 1) throw new IllegalStateException("게시글을 저장하지 못했습니다");
            PostVO created = postDAO.selectById(p.getId());
            auditService.success(AuditAction.POST_CREATE, target(created), null);
            return toAdmin(created);
        });
    }

    @Override
    public AdminPost savePost(AdminUserVO me, long id, PostInput input) {
        PostVO post = load(id);
        checkVersion(post, input.version());
        if ("trashed".equals(post.getStatus())) throw invalidState("휴지통의 글은 복원한 뒤 수정할 수 있습니다.");
        AdminBoard board = boardService.findBoard(post.getBoardKey());
        Content c = prepare(input, board == null ? List.of() : board.categories());
        return tx.execute(status -> {
            PostVO p = new PostVO();
            p.setId(id);
            p.setVersion(post.getVersion());
            p.setUpdatedBy(me.getName());
            c.apply(p, json);
            if (postDAO.updateDraft(p) == 0) throw afterRace(id);
            PostVO saved = postDAO.selectById(id);
            auditService.success(AuditAction.POST_SAVE, target(saved), null);
            return toAdmin(saved);
        });
    }

    /** 입력 확인 + 본문 정리 (도우미 호출 — 트랜잭션 밖) */
    private Content prepare(PostInput in, List<String> boardCategories) {
        String title = Texts.trim(in.title());
        String category = PostPolicy.category(in.category());
        String body = in.bodyHtml() == null ? "" : in.bodyHtml();
        Map<String, String> errors = new HashMap<>(PostPolicy.validate(title, category, boardCategories, false, false));
        if (body.length() > PostPolicy.BODY_MAX) errors.put("body", "본문은 1MB 이하로 입력하세요.");
        List<String> attachmentIds = new ArrayList<>();
        if (in.attachments() != null) for (AttachmentRef a : in.attachments()) attachmentIds.add(a == null || a.id() == null ? "" : a.id());
        if (attachmentIds.size() > PostPolicy.ATTACHMENTS_MAX) {
            errors.put("attachments", "첨부파일은 " + PostPolicy.ATTACHMENTS_MAX + "개까지 등록할 수 있습니다.");
        } else if (!files.existing(attachmentIds).containsAll(attachmentIds)) {
            errors.put("attachments", "업로드되지 않은 첨부파일이 있습니다. 다시 첨부하세요.");
        }
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        ContentRules.Sanitized clean = rules.sanitize(body, siteService.getContentStyle(), files.existing(fileRefs(body)));
        if (clean.fileRefs().size() > PostPolicy.FILE_REFS_MAX) {
            throw ApiException.invalid(Map.of("body", "본문에 넣은 파일(이미지·링크)은 " + PostPolicy.FILE_REFS_MAX + "개까지입니다."));
        }
        // 정리하면 늘 수 있다(& → &amp;) — 저장하는 본문도 1M자 이하 (독립 검토)
        if (clean.html().length() > PostPolicy.BODY_MAX) throw ApiException.invalid(Map.of("body", "본문은 1MB 이하로 입력하세요. (정리 후 길이 기준)"));
        // 본문이 쓰는 파일은 실제로 있는 것만 저장한다 — 공개 판정·사이트 이미지 목록에 쓰인다
        Set<String> existingRefs = files.existing(clean.fileRefs());
        List<String> refs = clean.fileRefs().stream().filter(existingRefs::contains).toList();
        return new Content(title, category, Boolean.TRUE.equals(in.pinned()), clean.html(), clean.compareKey(), attachmentIds, refs);
    }

    private record Content(String title, String category, boolean pinned, String body, String compareKey, List<String> attachmentIds,
                           List<String> fileRefs) {
        void apply(PostVO p, ObjectMapper json) {
            p.setDraftTitle(title);
            p.setDraftCategory(category);
            p.setDraftPinned(pinned);
            p.setDraftBody(body);
            p.setDraftCompare(compareKey);
            try {
                p.setDraftAttachmentsJson(json.writeValueAsString(attachmentIds));
                p.setDraftFileRefsJson(json.writeValueAsString(fileRefs));
            } catch (JsonProcessingException e) {
                throw new IllegalStateException(e);
            }
        }
    }

    // ---------------------------------------------------------------- 상태 바꾸기

    @Override
    public AdminPost changeStatus(AdminUserVO me, long id, String action, Integer version) {
        PostVO post = load(id);
        if (!List.of("publish", "unpublish", "trash", "restore").contains(action)) throw ApiException.notFound("Not Found");
        checkVersion(post, version);
        String status = post.getStatus();
        Map<String, Object> params = new HashMap<>();
        params.put("id", id);
        params.put("version", post.getVersion());
        params.put("updatedBy", me.getName());
        AuditAction audit;
        switch (action) {
            case "publish" -> {
                if ("trashed".equals(status)) throw invalidState("휴지통의 글은 게시할 수 없습니다.");
                checkBeforePublish(post);
                audit = AuditAction.POST_PUBLISH;
            }
            case "unpublish" -> {
                if (!"published".equals(status)) throw invalidState("게시 중인 글만 게시 중단할 수 있습니다.");
                params.put("from", status);
                params.put("status", "unpublished");
                audit = AuditAction.POST_UNPUBLISH;
            }
            case "trash" -> {
                if ("trashed".equals(status)) throw invalidState("이미 휴지통에 있는 글입니다.");
                params.put("from", status);
                params.put("status", "trashed");
                audit = AuditAction.POST_TRASH;
            }
            default -> { // restore — 초안으로 (자동 재게시하지 않는다)
                if (!"trashed".equals(status)) throw invalidState("휴지통의 글만 복원할 수 있습니다.");
                params.put("from", status);
                params.put("status", "draft");
                audit = AuditAction.POST_RESTORE;
            }
        }
        AuditAction done = audit;
        return tx.execute(s -> {
            int rows = "publish".equals(action) ? postDAO.publish(params) : postDAO.updateStatus(params);
            if (rows == 0) throw afterRace(id);
            PostVO changed = postDAO.selectById(id);
            auditService.success(done, target(changed), null);
            return toAdmin(changed);
        });
    }

    /** 게시 전 확인 — 제목·분류·본문 필수, 본문 검사 오류가 있으면 거부(상태·공개본은 그대로) */
    private void checkBeforePublish(PostVO post) {
        AdminBoard board = boardService.findBoard(post.getBoardKey());
        ContentRules.CheckResult check = rules.check(post.getDraftBody(), files.existing(fileRefs(post.getDraftBody())));
        Map<String, String> errors = PostPolicy.validate(post.getDraftTitle(), post.getDraftCategory(),
            board == null ? List.of() : board.categories(), true, check.empty());
        if (!errors.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "게시하려면 입력 내용을 확인하세요.", null, errors);
        if (check.blocking()) {
            long count = check.issues().stream().filter(i -> "error".equals(i.severity())).count();
            throw new ApiException(HttpStatus.BAD_REQUEST, "게시 전 검사에서 고칠 항목이 있습니다.", null,
                Map.of("body", "본문 검사 오류 " + count + "건을 고친 뒤 게시하세요.")).issues(check.issues());
        }
    }

    // ---------------------------------------------------------------- 공개

    @Override
    public PageResult<PublicPostSummary> listPublic(String boardKey, PublicQuery q) {
        AdminBoard board = boardService.findBoard(boardKey);
        if (board == null) throw ApiException.notFound(BOARD_NOT_FOUND);
        String query = blankToNull(Texts.trim(q.q()));
        if (query != null && query.length() > PostPolicy.QUERY_MAX) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "검색어는 100자 이하로 입력하세요.", null, Map.of("q", "검색어는 100자 이하로 입력하세요."));
        }
        String category = blankToNull(Texts.trim(q.category()));
        int page = Math.max(1, q.page());
        int size = q.size() == null ? board.listSize() : Math.min(50, Math.max(1, q.size()));
        Map<String, Object> params = new HashMap<>();
        params.put("board", board.key());
        params.put("q", query);
        params.put("category", category);
        long total = postDAO.countPublic(params);
        params.put("size", size);
        long offset = (long) (page - 1) * size;
        params.put("offset", offset);
        List<PublicPostSummary> items = new ArrayList<>();
        // 상단고정 글은 검색·분류 조건이 없을 때 첫 쪽 맨 위에 따로 (번호 0, total에 세지 않음)
        if (query == null && category == null && page == 1) {
            for (PostVO p : postDAO.selectPinnedPublic(board.key())) items.add(publicRow(p, 0));
        }
        List<PostVO> rows = postDAO.selectPublic(params);
        for (int i = 0; i < rows.size(); i++) items.add(publicRow(rows.get(i), total - offset - i));
        return new PageResult<>(items, page, size, total, pages(total, size));
    }

    @Override
    public PublicPostDetail getPublic(String boardKey, long id) {
        PostVO p = boardKey == null ? null : postDAO.selectPublicOne(Map.of("board", boardKey, "id", id));
        if (p == null) throw ApiException.notFound(NOT_FOUND);
        return new PublicPostDetail(p.getId(), p.getPubTitle(), p.getPublishedAt(), p.getPubBody(),
            files.describe(ids(p.getPubAttachmentsJson())), p.getPubCategory());
    }

    private PublicPostSummary publicRow(PostVO p, long number) {
        return new PublicPostSummary(p.getId(), number, p.getPubTitle(), p.getPublishedAt(), p.isPubHasAttachment(),
            p.getPubThumbUrl(), p.getPubCategory(), Boolean.TRUE.equals(p.getPubPinned()));
    }

    // ----------------------------------------------------------------

    private PostVO load(long id) {
        PostVO p = postDAO.selectById(id);
        if (p == null) throw ApiException.notFound(NOT_FOUND);
        return p;
    }

    private static void checkVersion(PostVO post, Integer version) {
        if (version == null) throw ApiException.invalid(Map.of("version", "버전이 없습니다. 새로고침한 뒤 다시 하세요."));
        if (version != post.getVersion()) throw versionConflict();
    }

    /** 확인 뒤 쓰기 직전에 다른 요청이 먼저 바꿨을 때 — 지금 상태로 판단 */
    private ApiException afterRace(long id) {
        PostVO now = postDAO.selectById(id);
        return now == null ? ApiException.notFound(NOT_FOUND) : versionConflict();
    }

    private static ApiException versionConflict() {
        return ApiException.conflict("version-conflict", "다른 사용자가 먼저 이 글을 저장했습니다. 내 입력은 그대로 두었으니 최신 내용을 확인한 뒤 다시 저장하세요.");
    }

    private static ApiException invalidState(String message) {
        return ApiException.conflict("invalid-state", message);
    }

    /** 미게시 변경 — 제목·분류·고정·첨부·정규화 본문 비교. 본문·첨부 비교는 DB가 한다(목록에서 본문을 읽지 않게) */
    private static boolean unpublishedChanges(PostVO p) {
        return "published".equals(p.getStatus()) && p.getPubTitle() != null && (p.isBodyChanged() || p.isAttachmentsChanged()
            || !Objects.equals(p.getDraftTitle(), p.getPubTitle())
            || !Objects.equals(p.getDraftCategory(), p.getPubCategory())
            || p.isDraftPinned() != Boolean.TRUE.equals(p.getPubPinned()));
    }

    private AdminPost toAdmin(PostVO p) {
        List<String> draftFiles = ids(p.getDraftAttachmentsJson());
        boolean changed = unpublishedChanges(p);
        return new AdminPost(p.getId(), p.getBoardKey(), p.getDraftTitle(), p.getDraftCategory(), p.isDraftPinned(), p.getDraftBody(),
            files.describe(draftFiles), p.getStatus(), changed, p.getVersion(), p.getUpdatedAt(), p.getUpdatedBy(), p.getPublishedAt());
    }

    private static Target target(PostVO p) {
        return new Target("post", String.valueOf(p.getId()), "게시글 #" + p.getId() + " \"" + p.getDraftTitle() + "\"");
    }

    /** 본문에 나오는 /files/{id} 후보 — 실제로 있는 파일인지는 FileLookup이 판단 */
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

    private static int pages(long total, int size) {
        return (int) Math.max(1, (total + size - 1) / size);
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v;
    }
}
