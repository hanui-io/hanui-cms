package io.hanui.cms.audit.service;

import io.hanui.cms.audit.service.AuditDtos.Actor;
import io.hanui.cms.audit.service.AuditDtos.AuditPage;
import io.hanui.cms.audit.service.AuditDtos.AuditQuery;
import io.hanui.cms.audit.service.AuditDtos.Target;

/**
 * 변경 기록 (계약 "변경 기록") — 남기는 것: 성공한 쓰기, 권한 거부(403, csrf-invalid 제외), 로그인 성공·실패·잠김·사용 중지.
 * 쓰기 기록은 바꾸는 트랜잭션 안에서 부른다 — 기록이 실패하면 변경도 되돌아간다(기록 없는 변경을 남기지 않음).
 */
public interface AuditService {

    String SUCCESS = "success";
    String DENIED = "denied";
    String FAILURE = "failure";

    /** 지금 로그인한 사용자가 한 일 (수행자·IP는 현재 요청에서) */
    void success(AuditAction action, Target target, String detail);

    /** 수행자를 직접 정해 남긴다 (로그인·로그아웃처럼 보안 문맥 밖) */
    void record(Actor actor, AuditAction action, String result, Target target, String detail);

    /** 권한 없는 요청 (403) */
    void denied(String method, String path, String message);

    AuditPage list(AuditQuery query);
}
