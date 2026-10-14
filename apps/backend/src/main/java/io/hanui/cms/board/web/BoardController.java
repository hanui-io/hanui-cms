package io.hanui.cms.board.web;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.auth.Roles;
import io.hanui.cms.board.service.BoardDtos.AdminBoard;
import io.hanui.cms.board.service.BoardDtos.BoardInput;
import io.hanui.cms.board.service.BoardDtos.PublicBoard;
import io.hanui.cms.board.service.BoardService;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 게시판 — 조회는 로그인한 모든 역할, 추가·수정은 기관 관리자 (게시판 추가는 사이트 구조 변경) */
@RestController
public class BoardController {

    private static final String ADMIN_ONLY = "게시판 설정 권한이 없습니다.";

    private final BoardService boardService;

    public BoardController(BoardService boardService) {
        this.boardService = boardService;
    }

    @GetMapping("/api/public/boards")
    public List<PublicBoard> listPublic() {
        return boardService.listPublicBoards();
    }

    @GetMapping("/api/admin/boards")
    public List<AdminBoard> list() {
        return boardService.listBoards();
    }

    @GetMapping("/api/admin/boards/{board}")
    public AdminBoard get(@PathVariable("board") String key) {
        return boardService.getBoard(key);
    }

    @PostMapping("/api/admin/boards")
    @ResponseStatus(HttpStatus.CREATED)
    public AdminBoard create(@AuthenticationPrincipal AdminUserVO me, @RequestBody BoardInput body) {
        Roles.requireAdmin(me, ADMIN_ONLY);
        return boardService.createBoard(body);
    }

    @PutMapping("/api/admin/boards/{board}")
    public AdminBoard update(@AuthenticationPrincipal AdminUserVO me, @PathVariable("board") String key, @RequestBody BoardInput body) {
        Roles.requireAdmin(me, ADMIN_ONLY);
        return boardService.updateBoard(key, body);
    }
}
