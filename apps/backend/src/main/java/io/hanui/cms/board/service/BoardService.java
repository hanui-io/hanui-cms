package io.hanui.cms.board.service;

import io.hanui.cms.board.service.BoardDtos.AdminBoard;
import io.hanui.cms.board.service.BoardDtos.BoardInput;
import io.hanui.cms.board.service.BoardDtos.PublicBoard;
import java.util.List;

/** 게시판 — 계약 /api/admin/boards* · /api/public/boards */
public interface BoardService {

    List<AdminBoard> listBoards();

    AdminBoard getBoard(String key);

    /** 게시판 주소 → 이름 (만든 순, 게시글 수 없이 — 메뉴 대상 확인용) */
    java.util.Map<String, String> boardNames();

    /** 없으면 null (게시글 작성의 boardKey 확인 등) */
    AdminBoard findBoard(String key);

    AdminBoard createBoard(BoardInput input);

    AdminBoard updateBoard(String key, BoardInput input);

    List<PublicBoard> listPublicBoards();

    /** 개발용 예시 게시판 (hanui.dev-accounts=true이고 게시판이 없을 때) */
    void bootstrapIfEmpty(boolean devData);
}
