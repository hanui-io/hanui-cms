package io.hanui.cms.menu.service.impl;

import io.hanui.cms.menu.service.MenuVO;
import java.util.Map;
import org.egovframe.rte.psl.dataaccess.EgovAbstractMapper;
import org.springframework.stereotype.Repository;

/** 메뉴 DAO (mapper/menu/MenuMapper.xml) */
@Repository("menuDAO")
public class MenuDAO extends EgovAbstractMapper {

    public MenuVO selectMenu() { return selectOne("menu.selectMenu"); }
    public int updateMenu(Map<String, Object> params) { return update("menu.updateMenu", params); }
    public int seedMenu(String groupsJson) { return update("menu.seedMenu", groupsJson); }
}
