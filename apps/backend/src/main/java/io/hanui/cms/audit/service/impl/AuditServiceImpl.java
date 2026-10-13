package io.hanui.cms.audit.service.impl;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.audit.service.AuditAction;
import io.hanui.cms.audit.service.AuditDtos.Actor;
import io.hanui.cms.audit.service.AuditDtos.AuditEvent;
import io.hanui.cms.audit.service.AuditDtos.AuditPage;
import io.hanui.cms.audit.service.AuditDtos.AuditQuery;
import io.hanui.cms.audit.service.AuditDtos.Target;
import io.hanui.cms.audit.service.AuditEventVO;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.common.ApiException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

@Service("auditService")
public class AuditServiceImpl extends EgovAbstractServiceImpl implements AuditService {

    /** 칸 길이 상한 — 긴 제목·경로가 기록을 키우지 않게 */
    private static final int LABEL_MAX = 300;
    private static final int DETAIL_MAX = 1000;

    private final AuditDAO auditDAO;

    public AuditServiceImpl(AuditDAO auditDAO) {
        this.auditDAO = auditDAO;
    }

    @Override
    public void success(AuditAction action, Target target, String detail) {
        record(currentActor(), action, SUCCESS, target, detail);
    }

    @Override
    public void record(Actor actor, AuditAction action, String result, Target target, String detail) {
        AuditEventVO e = new AuditEventVO();
        if (actor != null) {
            e.setActorId(actor.id());
            e.setActorUsername(actor.username());
            e.setActorName(actor.name());
        }
        e.setAction(action.key());
        if (target != null) {
            e.setTargetType(target.type());
            e.setTargetId(target.id());
            e.setTargetLabel(cut(target.label(), LABEL_MAX));
        }
        e.setResult(result);
        e.setDetail(cut(detail, DETAIL_MAX));
        e.setIp(currentIp());
        auditDAO.insertEvent(e);
    }

    /** 거부 기록이 실패해도 응답은 403 그대로 (요청은 이미 막혔다) — 오류는 서버 로그로 */
    @Override
    public void denied(String method, String path, String message) {
        try {
            record(currentActor(), AuditAction.ACCESS_DENIED, DENIED, new Target("request", null, method + " " + path), message);
        } catch (RuntimeException e) {
            // 경로는 사용자 입력 — 줄바꿈을 지워 로그 줄 위조를 막는다
            egovLogger.error("권한 거부를 변경 기록에 남기지 못했습니다: {} {}", method, path.replaceAll("[\\r\\n]", "_"), e);
        }
    }

    @Override
    public AuditPage list(AuditQuery q) {
        Map<String, String> errors = new HashMap<>();
        if (q.category() != null && !AuditAction.CATEGORIES.contains(q.category())) errors.put("category", "알 수 없는 분류입니다.");
        if (q.result() != null && !List.of(SUCCESS, DENIED, FAILURE).contains(q.result())) errors.put("result", "알 수 없는 결과입니다.");
        if (!errors.isEmpty()) throw ApiException.invalid(errors);
        int page = Math.max(1, q.page());
        int size = Math.min(100, Math.max(1, q.size()));
        Map<String, Object> params = new HashMap<>();
        params.put("actions", q.category() == null ? null : AuditAction.keysOf(q.category()));
        params.put("actor", q.actor() == null ? null : "%" + likeEscape(q.actor()) + "%");
        params.put("result", q.result());
        params.put("from", q.from());
        params.put("to", q.to());
        long total = auditDAO.countEvents(params);
        params.put("size", size);
        params.put("offset", (long) (page - 1) * size);
        List<AuditEvent> items = auditDAO.selectEvents(params).stream().map(AuditEvent::of).toList();
        int totalPages = (int) Math.max(1, (total + size - 1) / size);
        return new AuditPage(items, page, size, total, totalPages);
    }

    /** 지금 요청의 로그인 사용자 (SessionUserFilter가 붙인 계정) */
    private static Actor currentActor() {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getPrincipal() instanceof AdminUserVO u ? new Actor(u.getId(), u.getUsername(), u.getName()) : null;
    }

    /** 접속 IP — 리버스 프록시 뒤면 HANUI_FORWARD_HEADERS·HANUI_TRUSTED_PROXIES 설정이 있어야 실제 사용자 IP */
    private static String currentIp() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes s ? s.getRequest().getRemoteAddr() : null;
    }

    private static String cut(String v, int max) {
        if (v == null || v.isBlank()) return null;
        return v.length() > max ? v.substring(0, max - 1) + "…" : v;
    }

    private static String likeEscape(String v) {
        return v.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
