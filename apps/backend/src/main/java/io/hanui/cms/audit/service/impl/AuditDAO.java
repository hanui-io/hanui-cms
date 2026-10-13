package io.hanui.cms.audit.service.impl;

import io.hanui.cms.audit.service.AuditEventVO;
import java.util.List;
import java.util.Map;
import org.egovframe.rte.psl.dataaccess.EgovAbstractMapper;
import org.springframework.stereotype.Repository;

/** 변경 기록 DAO (mapper/audit/AuditMapper.xml) — 넣기·읽기만 (고치기·지우기는 DB 트리거가 막는다) */
@Repository("auditDAO")
public class AuditDAO extends EgovAbstractMapper {

    public void insertEvent(AuditEventVO event) { insert("audit.insertEvent", event); }
    public long countEvents(Map<String, Object> params) { return selectOne("audit.countEvents", params); }
    public List<AuditEventVO> selectEvents(Map<String, Object> params) { return selectList("audit.selectEvents", params); }
}
