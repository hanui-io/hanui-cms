package io.hanui.cms.audit.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.OffsetDateTime;
import java.util.List;

/** 계약 스키마 (AuditEvent·AuditPage) */
public final class AuditDtos {

    private AuditDtos() {}

    /** 수행자 — 없는 아이디로 로그인 실패면 username만, 로그인 전 요청이면 actor 자체가 null */
    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record Actor(Long id, String username, String name) {}

    /** 대상 — id는 숫자 id도 문자열 (계약) */
    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record Target(String type, String id, String label) {}

    /** 변경 기록 한 줄 — actor는 null이어도 칸을 보낸다(계약 "빈 값") */
    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record AuditEvent(long id, OffsetDateTime at, @JsonInclude(JsonInclude.Include.ALWAYS) Actor actor, String action,
                             Target target, String result, String detail, String ip) {
        public static AuditEvent of(AuditEventVO v) {
            Actor actor = v.getActorUsername() == null ? null : new Actor(v.getActorId(), v.getActorUsername(), v.getActorName());
            Target target = v.getTargetType() == null ? null : new Target(v.getTargetType(), v.getTargetId(), v.getTargetLabel());
            return new AuditEvent(v.getId(), v.getAt(), actor, v.getAction(), target, v.getResult(), v.getDetail(), v.getIp());
        }
    }

    public record AuditPage(List<AuditEvent> items, int page, int size, long total, int totalPages) {}

    /** 조회 조건 (계약 listAudit) — 빈 값은 null */
    public record AuditQuery(String category, String actor, String result, java.time.LocalDate from, java.time.LocalDate to, int page, int size) {}
}
