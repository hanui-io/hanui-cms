package io.hanui.cms.site.service.impl;

import io.hanui.cms.site.service.PasswordPolicy;
import io.hanui.cms.site.service.SiteSettingsVO;
import org.egovframe.rte.psl.dataaccess.EgovAbstractMapper;
import org.springframework.stereotype.Repository;

/** 사이트 설정 DAO — 전자정부 실행환경 MyBatis 기본 클래스 (mapper/site/SiteMapper.xml) */
@Repository("siteDAO")
public class SiteDAO extends EgovAbstractMapper {

    public SiteSettingsVO selectSiteSettings() {
        return selectOne("site.selectSiteSettings");
    }

    public PasswordPolicy selectPasswordPolicy() {
        return selectOne("site.selectPasswordPolicy");
    }

    public SiteSettingsVO selectAdminSettings() {
        return selectOne("site.selectAdminSettings");
    }

    public int updateSettings(SiteSettingsVO settings) {
        return update("site.updateSettings", settings);
    }

    public String selectContentStyle() {
        return selectOne("site.selectContentStyle");
    }
}
