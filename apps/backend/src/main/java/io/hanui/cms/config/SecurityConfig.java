package io.hanui.cms.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.account.service.AccountService;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.auth.SessionUserFilter;
import io.hanui.cms.common.ErrorBody;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfException;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;
import org.springframework.web.util.UrlPathHelper;

/**
 * 인증·권한·CSRF (계약 "인증 (실제 백엔드)").
 * - 세션 쿠키 HANUI_SESSION(HttpOnly·SameSite=Lax, 운영은 Secure — application.yml). 로그인은 AuthController가 직접 처리하고
 *   요청마다 SessionUserFilter가 DB 계정과 맞춰 권한을 붙인다(스프링 시큐리티 세션 저장은 쓰지 않음).
 * - 공개 API·파일·CSRF 토큰·로그인·로그아웃은 누구나, 계정 관리는 기관 관리자, 그 밖의 관리자 API는 로그인 필요.
 * - CSRF: XSRF-TOKEN 쿠키(HttpOnly 아님) 값을 X-XSRF-TOKEN 헤더로 그대로 보낸다 — xor 아닌 기본 처리기. 실패는 403 csrf-invalid.
 * - 401·403도 ErrorBody(JSON). 로그인한 사용자의 403은 변경 기록(access.denied)에 남긴다 — csrf-invalid는 빼고(계약).
 */
@Configuration
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public CsrfTokenRepository csrfTokenRepository() {
        return CookieCsrfTokenRepository.withHttpOnlyFalse();
    }

    /** 방화벽이 거부한 요청(../·인코딩된 경로 조작·이상한 헤더 등)도 ErrorBody(JSON) 400으로 — 빈 응답을 내지 않는다 */
    @Bean
    public org.springframework.security.web.firewall.RequestRejectedHandler requestRejectedHandler(ObjectMapper json) {
        return (req, res, e) -> write(res, json, HttpServletResponse.SC_BAD_REQUEST, ErrorBody.of("요청 형식이 올바르지 않습니다."));
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http, ObjectMapper json, AccountService accountService,
                                           CsrfTokenRepository csrfTokenRepository, AuditService auditService) throws Exception {
        CsrfTokenRequestAttributeHandler csrfHandler = new CsrfTokenRequestAttributeHandler();
        csrfHandler.setCsrfRequestAttributeName(null); // 지연 로딩 대신 요청마다 토큰을 읽게 (SPA)
        http
            .csrf(csrf -> csrf.csrfTokenRepository(csrfTokenRepository).csrfTokenRequestHandler(csrfHandler))
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.NEVER))
            .securityContext(c -> c.requireExplicitSave(true))
            .addFilterAfter(new SessionUserFilter(accountService, json, auditService), SecurityContextHolderFilter.class)
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/public/**", "/files/**").permitAll()
                .requestMatchers("/api/admin/auth/csrf", "/api/admin/auth/login", "/api/admin/auth/logout").permitAll()
                .requestMatchers("/api/admin/users", "/api/admin/users/**", "/api/admin/audit", "/api/admin/audit/**").hasRole("ADMIN")
                .requestMatchers("/api/admin/**").authenticated()
                .requestMatchers("/error").permitAll()
                // 새로 생기는 /api 경로는 기본으로 로그인 필요 — 공개는 위에서 명시한 것만 (보안 검토 L9)
                .requestMatchers("/api/**").authenticated()
                .anyRequest().permitAll())
            // 보안 헤더 — API·파일 응답이 문서로 열려도 스크립트·외부 자원·다른 사이트 안에 넣기를 막는다
            // (X-Content-Type-Options·X-Frame-Options·Cache-Control은 스프링 시큐리티 기본, HSTS는 HTTPS일 때 기본)
            .headers(h -> h
                .contentSecurityPolicy(c -> c.policyDirectives("default-src 'none'; frame-ancestors 'none'; base-uri 'none'"))
                .referrerPolicy(r -> r.policy(org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER)))
            .formLogin(form -> form.disable())
            .httpBasic(basic -> basic.disable())
            .logout(logout -> logout.disable())
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint((req, res, e) -> {
                    Object reason = req.getAttribute(SessionUserFilter.REASON_ATTRIBUTE);
                    write(res, json, HttpServletResponse.SC_UNAUTHORIZED, ErrorBody.of(reason != null ? reason.toString() : "로그인이 필요합니다."));
                })
                .accessDeniedHandler((req, res, e) -> {
                    if (e instanceof CsrfException) {
                        write(res, json, HttpServletResponse.SC_FORBIDDEN, ErrorBody.of("보안 토큰이 맞지 않습니다. 새로고침한 뒤 다시 시도하세요.", "csrf-invalid"));
                        return;
                    }
                    auditService.denied(req.getMethod(), PATH_HELPER.getPathWithinApplication(req), "권한이 없습니다.");
                    write(res, json, HttpServletResponse.SC_FORBIDDEN, ErrorBody.of("권한이 없습니다."));
                }));
        return http.build();
    }

    private static final UrlPathHelper PATH_HELPER = new UrlPathHelper();

    private static void write(HttpServletResponse res, ObjectMapper json, int status, ErrorBody body) throws IOException {
        res.setStatus(status);
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        res.setCharacterEncoding("UTF-8");
        json.writeValue(res.getOutputStream(), body);
    }
}
