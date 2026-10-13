package io.hanui.cms.audit.web;

import io.hanui.cms.audit.service.AuditDtos.AuditPage;
import io.hanui.cms.audit.service.AuditDtos.AuditQuery;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.common.ApiException;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** 변경 기록 (기관 관리자, 조회 전용) — 계약 /api/admin/audit. 고치기·지우기 API는 두지 않고 405 */
@RestController
public class AuditController {

    private final AuditService auditService;

    public AuditController(AuditService auditService) {
        this.auditService = auditService;
    }

    @GetMapping("/api/admin/audit")
    public AuditPage list(@RequestParam(required = false) String category,
                          @RequestParam(required = false) String actor,
                          @RequestParam(required = false) String result,
                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                          @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                          @RequestParam(defaultValue = "1") int page,
                          @RequestParam(defaultValue = "30") int size) {
        return auditService.list(new AuditQuery(blankToNull(category), blankToNull(actor), blankToNull(result), from, to, page, size));
    }

    @RequestMapping(value = "/api/admin/audit", method = {RequestMethod.POST, RequestMethod.PUT, RequestMethod.PATCH, RequestMethod.DELETE})
    public void writeNotAllowed() {
        throw notAllowed();
    }

    @GetMapping("/api/admin/audit/**")
    public void subPathReadNotAllowed() {
        throw notAllowed();
    }

    @RequestMapping(value = "/api/admin/audit/**", method = {RequestMethod.POST, RequestMethod.PUT, RequestMethod.PATCH, RequestMethod.DELETE})
    public void subPathWriteNotAllowed() {
        throw notAllowed();
    }

    private static ApiException notAllowed() {
        return new ApiException(HttpStatus.METHOD_NOT_ALLOWED, "변경 기록은 고치거나 지울 수 없습니다.");
    }

    private static String blankToNull(String v) {
        return v == null || v.isBlank() ? null : v.trim();
    }
}
