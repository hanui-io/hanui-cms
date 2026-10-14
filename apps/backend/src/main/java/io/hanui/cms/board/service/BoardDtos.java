package io.hanui.cms.board.service;

import java.time.OffsetDateTime;
import java.util.List;

/** 계약 스키마 (AdminBoard·AdminBoardInput·AdminBoardUpdateInput·PublicBoard) */
public final class BoardDtos {

    private BoardDtos() {}

    public record AdminBoard(String key, String name, int listSize, List<String> categories, int postCount, OffsetDateTime createdAt) {}

    /** 추가(key 필요)·수정(key 무시, 주소는 바꿀 수 없다) 입력 */
    public record BoardInput(String key, String name, Integer listSize, List<String> categories) {}

    public record PublicBoard(String key, String name, int listSize, List<String> categories) {}
}
