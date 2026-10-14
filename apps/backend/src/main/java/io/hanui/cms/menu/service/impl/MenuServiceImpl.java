package io.hanui.cms.menu.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.audit.service.AuditAction;
import io.hanui.cms.audit.service.AuditDtos.Target;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.board.service.BoardService;
import io.hanui.cms.common.ApiException;
import io.hanui.cms.menu.service.MenuDtos.AdminMenu;
import io.hanui.cms.menu.service.MenuDtos.Group;
import io.hanui.cms.menu.service.MenuDtos.Item;
import io.hanui.cms.menu.service.MenuDtos.PublicMenuNode;
import io.hanui.cms.menu.service.MenuDtos.TargetInfo;
import io.hanui.cms.menu.service.MenuPolicy;
import io.hanui.cms.menu.service.MenuService;
import io.hanui.cms.menu.service.MenuVO;
import io.hanui.cms.page.service.PageService;
import io.hanui.cms.page.service.PageService.PageState;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 메뉴 — 규칙은 mock·menu-validation.ts와 같다. 분류는 7개까지 추가·삭제, 항목은 있는 게시판·페이지만(휴지통 페이지도 연결은 유지, 방문자에게만 숨김),
 * 같은 대상은 한 번만. 공개 메뉴는 숨김·게시 중이 아닌 대상·빈 분류를 뺀다. 저장은 version 확인 + 변경 기록을 한 트랜잭션으로.
 */
@Service("menuService")
public class MenuServiceImpl extends EgovAbstractServiceImpl implements MenuService {

    private static final Map<String, String> PAGE_STATE_REASON = Map.of(
        "draft", "페이지가 초안이라 방문자에게 숨겨집니다.",
        "unpublished", "페이지가 게시 중단되어 방문자에게 숨겨집니다.",
        "trashed", "페이지가 휴지통에 있어 방문자에게 숨겨집니다.");

    private final MenuDAO menuDAO;
    private final MenuStore store;
    private final BoardService boardService;
    private final PageService pageService;
    private final AuditService auditService;
    private final ObjectMapper json;
    private final TransactionTemplate tx;
    private final Path devMenuFile;

    public MenuServiceImpl(MenuDAO menuDAO, MenuStore store, BoardService boardService, PageService pageService, AuditService auditService,
                           ObjectMapper json, PlatformTransactionManager transactionManager,
                           @Value("${hanui.dev-menu-file:../../packages/api/fixtures/dev-menu.json}") String devMenuFile) {
        this.menuDAO = menuDAO;
        this.store = store;
        this.boardService = boardService;
        this.pageService = pageService;
        this.auditService = auditService;
        this.json = json;
        this.tx = new TransactionTemplate(transactionManager);
        this.devMenuFile = Path.of(devMenuFile);
    }

    /** 대상 상태를 계산할 때 쓰는 게시판·페이지 */
    private record Sites(Map<String, String> boards, Map<String, PageState> pages) {
        TargetInfo info(io.hanui.cms.menu.service.MenuDtos.Target t) {
            if (t.isBoard()) {
                String name = boards.get(t.key());
                return name != null ? new TargetInfo("게시판: " + name, "/board/" + t.key(), true, null)
                    : new TargetInfo("게시판: " + t.key(), "/board/" + t.key(), false, "게시판이 없어 방문자에게 숨겨집니다.");
            }
            PageState p = pages.get(t.path());
            if (p == null) return new TargetInfo("페이지: /" + t.path(), "/" + t.path(), false, "페이지가 없어 방문자에게 숨겨집니다.");
            boolean live = "published".equals(p.status());
            return new TargetInfo("페이지: " + p.title(), "/" + p.path(), live, live ? null : PAGE_STATE_REASON.get(p.status()));
        }
    }

    private Sites sites() {
        Map<String, String> boards = boardService.boardNames();
        Map<String, PageState> pages = new LinkedHashMap<>();
        for (PageState p : pageService.pageStates()) pages.put(p.path(), p);
        return new Sites(boards, pages);
    }

    @Override
    public AdminMenu getMenu() {
        return toAdmin(menuDAO.selectMenu(), sites());
    }

    /** 연결할 수 있는 모든 대상(게시판, 휴지통이 아닌 페이지) + 지금 메뉴가 가리키는 대상의 상태 (mock menuTargets와 같음) */
    private AdminMenu toAdmin(MenuVO menu, Sites sites) {
        List<Group> groups = store.parse(menu.getGroupsJson());
        Map<String, TargetInfo> targets = new LinkedHashMap<>();
        for (String key : sites.boards().keySet()) {
            var t = io.hanui.cms.menu.service.MenuDtos.Target.board(key);
            targets.put(t.id(), sites.info(t));
        }
        for (PageState p : sites.pages().values()) {
            if ("trashed".equals(p.status())) continue;
            var t = io.hanui.cms.menu.service.MenuDtos.Target.page(p.path());
            targets.put(t.id(), sites.info(t));
        }
        for (Group g : groups) for (Item i : g.items()) targets.put(i.target().id(), sites.info(i.target()));
        return new AdminMenu(groups, menu.getVersion(), menu.getUpdatedAt(), menu.getUpdatedBy(), targets);
    }

    @Override
    public AdminMenu saveMenu(AdminUserVO me, JsonNode rawGroups, Integer version) {
        MenuVO current = menuDAO.selectMenu();
        if (version == null) throw ApiException.invalid(Map.of("version", "버전이 없습니다. 새로고침한 뒤 다시 하세요."));
        if (version != current.getVersion()) throw conflict();
        if (rawGroups == null || !rawGroups.isArray()) throw ApiException.invalid(Map.of("groups", "메뉴 분류 목록이 없습니다."));
        List<Group> groups = MenuPolicy.normalize(rawGroups);
        Map<String, String> errors = new LinkedHashMap<>(MenuPolicy.validate(groups)); // 오류 순서 = 화면 순서
        Sites sites = sites();
        Set<String> seen = new HashSet<>();
        for (int gi = 0; gi < groups.size(); gi++) {
            List<Item> items = groups.get(gi).items();
            for (int ii = 0; ii < items.size(); ii++) {
                var t = items.get(ii).target();
                // 휴지통 페이지도 연결은 유지한다 — 방문자에게만 숨겨진다(관리 화면 안내와 같은 정책)
                boolean exists = t.isBoard() ? sites.boards().containsKey(t.key()) : sites.pages().containsKey(t.path());
                if (!exists) errors.put("item-" + gi + "-" + ii, "연결한 게시판·페이지가 없습니다. 항목을 빼세요.");
                else if (seen.contains(t.id())) errors.put("item-" + gi + "-" + ii, "같은 게시판·페이지가 메뉴에 이미 있습니다.");
                seen.add(t.id());
            }
        }
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        String groupsJson = write(groups);
        int itemCount = groups.stream().mapToInt(g -> g.items().size()).sum();
        return tx.execute(s -> {
            Map<String, Object> params = new HashMap<>();
            params.put("groupsJson", groupsJson);
            params.put("version", current.getVersion());
            params.put("updatedBy", me.getName());
            if (menuDAO.updateMenu(params) == 0) throw conflict();
            auditService.success(AuditAction.MENU_SAVE, new Target("menu", null, "공개 메뉴"), "분류 " + groups.size() + "개 · 항목 " + itemCount + "개");
            return toAdmin(menuDAO.selectMenu(), sites);
        });
    }

    /** 방문자용 — 숨긴 분류·항목, 게시 중이 아닌 대상, 빈 분류를 뺀다 (mock toPublicMenu와 같음) */
    @Override
    public List<PublicMenuNode> publicMenu() {
        Sites sites = sites();
        List<PublicMenuNode> result = new ArrayList<>();
        for (Group g : store.current()) {
            if (!g.visible()) continue;
            List<PublicMenuNode> children = new ArrayList<>();
            for (Item i : g.items()) {
                TargetInfo info = sites.info(i.target());
                if (i.visible() && info.available()) children.add(new PublicMenuNode(i.label(), info.path(), null));
            }
            if (!children.isEmpty()) result.add(new PublicMenuNode(g.label(), null, children));
        }
        return result;
    }

    @Override
    public void bootstrapIfEmpty(boolean devData) {
        if (!devData) return;
        try {
            JsonNode seed = json.readTree(Files.readString(devMenuFile)).path("cases");
            if (!seed.isArray()) return;
            if (menuDAO.seedMenu(write(MenuPolicy.normalize(seed))) == 1) egovLogger.warn("개발용 시작 메뉴를 넣었습니다 (hanui.dev-accounts=true).");
        } catch (IOException e) {
            egovLogger.warn("개발용 시작 메뉴 파일(hanui.dev-menu-file)을 읽지 못해 건너뜁니다.");
        }
    }

    private static ApiException conflict() {
        return ApiException.conflict("version-conflict", "다른 관리자가 먼저 메뉴를 저장했습니다. 최신 메뉴를 불러온 뒤 다시 바꾸세요.");
    }

    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
