package io.hanui.cms.board.service.impl;

import io.hanui.cms.board.service.BoardService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** 예시 구성(hanui.sample-content=true — 개발·시험·시연)에서 게시판이 없으면 예시 게시판을 만든다 — 운영은 비어 있는 채로 시작 */
@Component
@org.springframework.core.annotation.Order(10)
public class BoardBootstrap implements ApplicationRunner {

    private final BoardService boardService;
    private final boolean devData;

    public BoardBootstrap(BoardService boardService, @Value("${hanui.sample-content:false}") boolean devData) {
        this.boardService = boardService;
        this.devData = devData;
    }

    @Override
    public void run(ApplicationArguments args) {
        boardService.bootstrapIfEmpty(devData);
    }
}
