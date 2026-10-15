package io.hanui.cms.sitecss.service.impl;

import io.hanui.cms.sitecss.service.SiteCssVO;
import java.util.List;
import org.egovframe.rte.psl.dataaccess.EgovAbstractMapper;
import org.springframework.stereotype.Repository;

/** 본문 CSS DAO (mapper/sitecss/SiteCssMapper.xml) */
@Repository("siteCssDAO")
public class SiteCssDAO extends EgovAbstractMapper {

    public SiteCssVO selectCurrent() { return selectOne("sitecss.selectCurrent"); }
    public List<SiteCssVO> selectHistory() { return selectList("sitecss.selectHistory"); }
    public SiteCssVO selectVersion(int version) { return selectOne("sitecss.selectVersion", version); }
    public int insertVersion(SiteCssVO row) { return insert("sitecss.insertVersion", row); }
    public SiteCssVO selectPublicHead() { return selectOne("sitecss.selectPublicHead"); }
    public String selectCss(int version) { return selectOne("sitecss.selectCss", version); }
    public int deleteOld(int keepFrom) { return delete("sitecss.deleteOld", keepFrom); }
}
