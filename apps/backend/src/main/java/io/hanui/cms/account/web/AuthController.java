package io.hanui.cms.account.web;

import io.hanui.cms.account.service.AccountDtos.AdminUser;
import io.hanui.cms.account.service.AccountDtos.LoginRequest;
import io.hanui.cms.account.service.AccountDtos.LoginResponse;
import io.hanui.cms.account.service.AccountDtos.PasswordChangeInput;
import io.hanui.cms.account.service.AccountService;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.audit.service.AuditAction;
import io.hanui.cms.audit.service.AuditDtos.Actor;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.auth.SessionUser;
import io.hanui.cms.common.ApiException;
import org.springframework.http.HttpStatus;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

/** 인증·내 계정 — 계약 /api/admin/auth/* · /api/admin/account/password */
@RestController
public class AuthController {

    private final AccountService accountService;
    private final CsrfTokenRepository csrfTokenRepository;
    private final AuditService auditService;

    public AuthController(AccountService accountService, CsrfTokenRepository csrfTokenRepository, AuditService auditService) {
        this.accountService = accountService;
        this.csrfTokenRepository = csrfTokenRepository;
        this.auditService = auditService;
    }

    /** CSRF 토큰 받기 — 토큰을 명시적으로 읽어 XSRF-TOKEN 쿠키를 쓰게 한다 (계약 getCsrfToken) */
    @GetMapping("/api/admin/auth/csrf")
    public ResponseEntity<Void> csrf(HttpServletRequest request) {
        CsrfToken token = (CsrfToken) request.getAttribute(CsrfToken.class.getName());
        if (token != null) token.getToken();
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/api/admin/auth/login")
    public LoginResponse login(@RequestBody(required = false) LoginRequest body, HttpServletRequest request, HttpServletResponse response) {
        String username = body == null ? null : body.username();
        String password = body == null ? null : body.password();
        AdminUserVO user = accountService.login(username, password, request.getRemoteAddr());
        startSession(request, response, user);
        return new LoginResponse(accountService.view(user));
    }

    @PostMapping("/api/admin/auth/logout")
    public ResponseEntity<Void> logout(@AuthenticationPrincipal AdminUserVO user, HttpServletRequest request, HttpServletResponse response) {
        if (user != null) auditService.record(new Actor(user.getId(), user.getUsername(), user.getName()), AuditAction.LOGOUT, AuditService.SUCCESS, null, null);
        HttpSession session = request.getSession(false);
        if (session != null) session.invalidate();
        csrfTokenRepository.saveToken(null, request, response); // 토큰 새로 (계약: 로그아웃 때 바뀜)
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/admin/auth/me")
    public AdminUser me(@AuthenticationPrincipal AdminUserVO user) {
        return accountService.view(user);
    }

    /** 내 비밀번호 변경 — 다른 세션은 끊고(세션 버전 올림) 이 세션은 이어 간다 */
    @PostMapping("/api/admin/account/password")
    public LoginResponse changePassword(@AuthenticationPrincipal AdminUserVO user, @RequestBody(required = false) PasswordChangeInput body,
                                        HttpServletRequest request, HttpServletResponse response) {
        try {
            AdminUserVO changed = accountService.changePassword(user.getId(),
                body == null ? null : body.currentPassword(), body == null ? null : body.newPassword());
            startSession(request, response, changed);
            return new LoginResponse(accountService.view(changed));
        } catch (ApiException e) {
            // 현재 비밀번호를 5번 틀리면 세션을 끊는다 — 세션을 가로챈 사람이 비밀번호를 계속 추측하지 못하게 (보안 검토 L6)
            if (e.toBody().fieldErrors() != null && e.toBody().fieldErrors().containsKey("currentPassword")) {
                HttpSession session = request.getSession(false);
                if (session != null) {
                    Integer misses = (Integer) session.getAttribute(PASSWORD_MISSES);
                    int next = (misses == null ? 0 : misses) + 1;
                    if (next >= 5) {
                        session.invalidate();
                        throw new ApiException(HttpStatus.UNAUTHORIZED, "현재 비밀번호를 여러 번 틀려 로그아웃했습니다. 다시 로그인하세요.");
                    }
                    session.setAttribute(PASSWORD_MISSES, next);
                }
            }
            throw e;
        }
    }

    private static final String PASSWORD_MISSES = "HANUI_PASSWORD_MISSES";

    /** 세션 고정 방지(새 세션 ID) + 로그인 정보 저장 + CSRF 토큰 새로 */
    private void startSession(HttpServletRequest request, HttpServletResponse response, AdminUserVO user) {
        HttpSession old = request.getSession(false);
        if (old != null) old.invalidate();
        HttpSession session = request.getSession(true);
        session.setAttribute(SessionUser.ATTRIBUTE, new SessionUser(user.getId(), user.getSessionVersion()));
        csrfTokenRepository.saveToken(null, request, response);
    }
}
