package io.hanui.cms.auth;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.account.service.AccountService;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.common.ErrorBody;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.List;
import java.util.Set;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.UrlPathHelper;

/**
 * 요청마다 세션의 로그인 정보를 DB 계정과 맞춰 본다 (계약 "인증").
 * - 계정이 없거나 사용 중지·세션 버전이 다르면 세션 로그인 정보를 지우고 이유를 남긴다(401 문구).
 * - 맞으면 역할을 권한으로 붙인다 — 역할 변경이 기존 세션에도 바로 반영된다.
 * - 임시 비밀번호 상태면 정해진 요청 밖은 403 password-change-required.
 */
public class SessionUserFilter extends OncePerRequestFilter {

    public static final String REASON_ATTRIBUTE = "HANUI_AUTH_REASON";
    /** 임시 비밀번호 상태에서도 쓸 수 있는 요청 (계약 "인증") */
    private static final Set<String> PASSWORD_CHANGE_ALLOWED = Set.of(
        "/api/admin/auth/me", "/api/admin/account/password", "/api/admin/auth/logout", "/api/admin/auth/csrf", "/api/admin/content-policy");

    private static final UrlPathHelper PATH_HELPER = new UrlPathHelper();

    private final AccountService accountService;
    private final ObjectMapper json;
    private final AuditService auditService;

    public SessionUserFilter(AccountService accountService, ObjectMapper json, AuditService auditService) {
        this.accountService = accountService;
        this.json = json;
        this.auditService = auditService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
        throws ServletException, IOException {
        HttpSession session = request.getSession(false);
        SessionUser login = session == null ? null : (SessionUser) session.getAttribute(SessionUser.ATTRIBUTE);
        if (login != null) {
            AdminUserVO user = accountService.findById(login.userId());
            String reason = null;
            if (user == null) reason = "로그인이 필요합니다.";
            else if (!user.isActive()) reason = "사용이 중지된 계정입니다. 기관 관리자에게 문의하세요.";
            else if (user.getSessionVersion() != login.sessionVersion()) reason = switch (String.valueOf(user.getSessionEndReason())) {
                case "login-elsewhere" -> "다른 곳에서 같은 계정으로 로그인해 로그아웃됐습니다.";
                case "password" -> "비밀번호가 바뀌어 다시 로그인해야 합니다.";
                default -> "비밀번호나 계정 정보가 바뀌어 다시 로그인해야 합니다.";
            };
            if (reason != null) {
                session.removeAttribute(SessionUser.ATTRIBUTE);
                SecurityContextHolder.setContext(SecurityContextHolder.createEmptyContext());
                request.setAttribute(REASON_ATTRIBUTE, reason);
            } else {
                var auth = new UsernamePasswordAuthenticationToken(user, null,
                    List.of(new SimpleGrantedAuthority("ROLE_" + user.getRole().toUpperCase(java.util.Locale.ROOT))));
                // 요청마다 새 보안 문맥 — 기존 문맥 객체를 고치면 다른 요청에 남을 수 있다
                SecurityContext context = SecurityContextHolder.createEmptyContext();
                context.setAuthentication(auth);
                SecurityContextHolder.setContext(context);
                // 디코딩·정규화한 경로로 본다 — /api/%61dmin/… 같은 인코딩으로 게이트를 건너뛰지 못하게 (보안 검토 M2)
                String path = PATH_HELPER.getPathWithinApplication(request);
                if (path.startsWith("/api/admin/") && !PASSWORD_CHANGE_ALLOWED.contains(path) && accountService.requiresPasswordChange(user)) {
                    try {
                        auditService.denied(request.getMethod(), path, "임시 비밀번호를 먼저 바꾸세요.");
                    } finally {
                        SecurityContextHolder.clearContext();
                    }
                    response.setStatus(HttpServletResponse.SC_FORBIDDEN);
                    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
                    response.setCharacterEncoding("UTF-8");
                    json.writeValue(response.getOutputStream(), ErrorBody.of("임시 비밀번호를 먼저 바꾸세요.", "password-change-required"));
                    return;
                }
            }
        }
        try {
            chain.doFilter(request, response);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
