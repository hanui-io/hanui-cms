package io.hanui.cms.board.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.audit.service.AuditAction;
import io.hanui.cms.audit.service.AuditDtos.Target;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.board.service.BoardDtos.AdminBoard;
import io.hanui.cms.board.service.BoardDtos.BoardInput;
import io.hanui.cms.board.service.BoardDtos.PublicBoard;
import io.hanui.cms.board.service.BoardPolicy;
import io.hanui.cms.board.service.BoardService;
import io.hanui.cms.board.service.BoardVO;
import io.hanui.cms.common.ApiException;
import io.hanui.cms.common.Texts;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** 게시판 — 규칙은 mock·board-validation.ts와 같다. 추가·수정은 변경 기록과 한 트랜잭션 */
@Service("boardService")
public class BoardServiceImpl extends EgovAbstractServiceImpl implements BoardService {

    private static final String NOT_FOUND = "게시판을 찾을 수 없습니다.";
    private static final String DUPLICATE = "이미 사용 중인 게시판 주소입니다.";
    private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};

    private final BoardDAO boardDAO;
    private final AuditService auditService;
    private final ObjectMapper json;

    public BoardServiceImpl(BoardDAO boardDAO, AuditService auditService, ObjectMapper json) {
        this.boardDAO = boardDAO;
        this.auditService = auditService;
        this.json = json;
    }

    @Override
    public List<AdminBoard> listBoards() {
        return boardDAO.selectAll().stream().map(this::toAdmin).toList();
    }

    @Override
    public AdminBoard getBoard(String key) {
        return toAdmin(load(key));
    }

    @Override
    public java.util.Map<String, String> boardNames() {
        java.util.Map<String, String> names = new java.util.LinkedHashMap<>();
        for (BoardVO b : boardDAO.selectNames()) names.put(b.getKey(), b.getName());
        return names;
    }

    @Override
    public AdminBoard findBoard(String key) {
        BoardVO board = key == null || !BoardPolicy.KEY_PATTERN.matcher(key).matches() ? null : boardDAO.selectByKey(key);
        return board == null ? null : toAdmin(board);
    }

    @Override
    @Transactional
    public AdminBoard createBoard(BoardInput input) {
        String key = Texts.trim(input.key());
        String name = Texts.trim(input.name());
        List<String> categories = BoardPolicy.normalizeCategories(input.categories());
        String listType = BoardPolicy.normalizeListType(input.listType());
        Map<String, String> errors = BoardPolicy.validate(key, name, input.listSize(), listType, categories, true);
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        BoardVO board = new BoardVO();
        board.setKey(key);
        board.setName(name);
        board.setListSize(input.listSize());
        board.setListType(listType);
        board.setCategoriesJson(write(categories));
        if (boardDAO.insertBoard(board) == 0) throw duplicate();
        BoardVO created = boardDAO.selectByKey(key);
        auditService.success(AuditAction.BOARD_CREATE, target(created), null);
        return toAdmin(created);
    }

    @Override
    @Transactional
    public AdminBoard updateBoard(String key, BoardInput input) {
        BoardVO before = load(key);
        String name = Texts.trim(input.name());
        List<String> categories = BoardPolicy.normalizeCategories(input.categories());
        String listType = BoardPolicy.normalizeListType(input.listType());
        Map<String, String> errors = BoardPolicy.validate(null, name, input.listSize(), listType, categories, false);
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        BoardVO board = new BoardVO();
        board.setKey(before.getKey());
        board.setName(name);
        board.setListSize(input.listSize());
        board.setListType(listType);
        board.setCategoriesJson(write(categories));
        if (boardDAO.updateBoard(board) == 0) throw ApiException.notFound(NOT_FOUND);
        BoardVO updated = boardDAO.selectByKey(before.getKey());
        auditService.success(AuditAction.BOARD_UPDATE, target(updated), changes(before, updated));
        return toAdmin(updated);
    }

    @Override
    public List<PublicBoard> listPublicBoards() {
        return boardDAO.selectAll().stream()
            .map(b -> new PublicBoard(b.getKey(), b.getName(), b.getListSize(), b.getListType(), read(b.getCategoriesJson()))).toList();
    }

    @Override
    @Transactional
    public void bootstrapIfEmpty(boolean devData) {
        if (!devData || boardDAO.countAll() > 0) return;
        // 개발·시험용 예시 — mock의 notices·resources와 같다.
        // mock에는 갤러리 예시(photos)가 하나 더 있지만, 백엔드는 예시 글을 만들지 않아
        // 빈 갤러리만 생기므로 두지 않았다.
        insertSample("notices", "공지사항", "list", List.of("일반", "채용", "입찰"));
        insertSample("resources", "자료실", "list", List.of());
        egovLogger.warn("예시 게시판 notices·resources를 만들었습니다 (hanui.sample-content=true).");
    }

    private void insertSample(String key, String name, String listType, List<String> categories) {
        BoardVO b = new BoardVO();
        b.setKey(key);
        b.setName(name);
        b.setListSize(10);
        b.setListType(listType);
        b.setCategoriesJson(write(categories));
        if (boardDAO.insertBoard(b) == 0) egovLogger.warn("예시 게시판이 이미 있습니다.");
    }

    // ----------------------------------------------------------------

    private BoardVO load(String key) {
        BoardVO board = key == null || !BoardPolicy.KEY_PATTERN.matcher(key).matches() ? null : boardDAO.selectByKey(key);
        if (board == null) throw ApiException.notFound(NOT_FOUND);
        return board;
    }

    private AdminBoard toAdmin(BoardVO b) {
        return new AdminBoard(b.getKey(), b.getName(), b.getListSize(), b.getListType(), read(b.getCategoriesJson()), b.getPostCount(), b.getCreatedAt());
    }

    private static Target target(BoardVO b) {
        return new Target("board", b.getKey(), b.getName() + " (/board/" + b.getKey() + ")");
    }

    /** 게시판 변경 내용 (변경 기록 detail) */
    private String changes(BoardVO before, BoardVO after) {
        List<String> list = new ArrayList<>();
        if (!before.getName().equals(after.getName())) list.add("이름: " + before.getName() + " → " + after.getName());
        if (before.getListSize() != after.getListSize()) list.add("목록 수: " + before.getListSize() + " → " + after.getListSize());
        if (!before.getListType().equals(after.getListType())) list.add("목록 형태: " + listTypeLabel(before.getListType()) + " → " + listTypeLabel(after.getListType()));
        List<String> oldCats = read(before.getCategoriesJson());
        List<String> newCats = read(after.getCategoriesJson());
        if (!oldCats.equals(newCats)) list.add("분류: " + label(oldCats) + " → " + label(newCats));
        return list.isEmpty() ? "바뀐 내용 없음" : String.join(", ", list);
    }

    private static String label(List<String> cats) {
        return cats.isEmpty() ? "(없음)" : String.join("·", cats);
    }

    /** 변경 기록은 담당자가 읽는 글이므로 코드 대신 화면과 같은 말로 적는다 */
    private static String listTypeLabel(String listType) {
        return "gallery".equals(listType) ? "갤러리" : "일반 목록";
    }

    private static ApiException duplicate() {
        return new ApiException(HttpStatus.CONFLICT, DUPLICATE, "duplicate", Map.of("key", DUPLICATE));
    }

    private List<String> read(String raw) {
        try {
            return raw == null ? List.of() : json.readValue(raw, STRING_LIST);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("게시판 분류 값을 읽지 못했습니다", e);
        }
    }

    private String write(List<String> categories) {
        try {
            return json.writeValueAsString(categories);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("게시판 분류 값을 저장하지 못했습니다", e);
        }
    }
}
