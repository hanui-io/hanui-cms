package io.hanui.cms.page.service.impl;

import io.hanui.cms.page.service.PageVO;
import java.util.List;
import java.util.Map;
import org.egovframe.rte.psl.dataaccess.EgovAbstractMapper;
import org.springframework.stereotype.Repository;

/** 고정 페이지 DAO (mapper/page/PageMapper.xml) */
@Repository("pageDAO")
public class PageDAO extends EgovAbstractMapper {

    public PageVO selectById(long id) { return selectOne("page.selectById", id); }
    public PageVO selectByPath(String path) { return selectOne("page.selectByPath", path); }
    public List<PageVO> selectAll(Map<String, Object> params) { return selectList("page.selectAll", params); }
    public int countAll() { return selectOne("page.countAll"); }
    public List<PageVO> selectStates() { return selectList("page.selectStates"); }
    public int insertPage(PageVO page) { return insert("page.insertPage", page); }
    public int updateDraft(PageVO page) { return update("page.updateDraft", page); }
    public int publish(Map<String, Object> params) { return update("page.publish", params); }
    public int updateStatus(Map<String, Object> params) { return update("page.updateStatus", params); }
    public PageVO selectPublic(String path) { return selectOne("page.selectPublic", path); }

    public List<PageVO> selectLiveChildren(String parent) {
        String prefix = parent.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "/%";
        return selectList("page.selectLiveChildren", Map.of("parent", parent, "prefix", prefix));
    }
}
