package io.hanui.cms.board.service.impl;

import io.hanui.cms.board.service.BoardService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** 개발(hanui.dev-accounts=true)에서 게시판이 없으면 예시 게시판을 만든다 — 운영은 비어 있는 채로 시작 */
@Component
@org.springframework.core.annotation.Order(10)
public class BoardBootstrap implements ApplicationRunner {

    private final BoardService boardService;
    private final boolean devData;

    public BoardBootstrap(BoardService boardService, @Value("${hanui.dev-accounts:false}") boolean devData) {
        this.boardService = boardService;
        this.devData = devData;
    }

    @Override
    public void run(ApplicationArguments args) {
        boardService.bootstrapIfEmpty(devData);
    }
}
