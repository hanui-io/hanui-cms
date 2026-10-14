package io.hanui.cms.board.service.impl;

import io.hanui.cms.board.service.BoardVO;
import java.util.List;
import org.egovframe.rte.psl.dataaccess.EgovAbstractMapper;
import org.springframework.stereotype.Repository;

/** 게시판 DAO (mapper/board/BoardMapper.xml) */
@Repository("boardDAO")
public class BoardDAO extends EgovAbstractMapper {

    public List<BoardVO> selectAll() { return selectList("board.selectAll"); }
    public BoardVO selectByKey(String key) { return selectOne("board.selectByKey", key); }
    public int countAll() { return selectOne("board.countAll"); }
    public List<BoardVO> selectNames() { return selectList("board.selectNames"); }
    public int insertBoard(BoardVO board) { return insert("board.insertBoard", board); }
    public int updateBoard(BoardVO board) { return update("board.updateBoard", board); }
}
