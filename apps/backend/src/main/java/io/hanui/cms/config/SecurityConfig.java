package io.hanui.cms.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.common.ErrorBody;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.MediaType;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfTokenRequestAttributeHandler;

/**
 * 인증·CSRF (계약 "인증 (실제 백엔드)").
 * - 공개 API·파일·CSRF 토큰은 누구나, 관리자 API는 로그인 세션(HttpOnly 쿠키) 필요.
 * - CSRF: XSRF-TOKEN 쿠키(HttpOnly 아님) 값을 X-XSRF-TOKEN 헤더로 그대로 보낸다 — xor 아닌 기본 처리기.
 * - 401·403도 ErrorBody(JSON). CSRF 실패는 403 code csrf-invalid.
 * 로그인·세션은 다음 단계에서 붙인다(지금은 공개 API만).
 */
@Configuration
public class SecurityConfig {

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http, ObjectMapper json) throws Exception {
        CsrfTokenRequestAttributeHandler csrfHandler = new CsrfTokenRequestAttributeHandler();
        csrfHandler.setCsrfRequestAttributeName(null); // 지연 로딩 대신 요청마다 토큰을 읽게 (SPA)
        http
            .csrf(csrf -> csrf
                .csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
                .csrfTokenRequestHandler(csrfHandler))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/public/**", "/files/**", "/api/admin/auth/csrf", "/api/admin/auth/login").permitAll()
                .requestMatchers("/api/admin/**").authenticated()
                .anyRequest().permitAll())
            .formLogin(form -> form.disable())
            .httpBasic(basic -> basic.disable())
            .exceptionHandling(ex -> ex
                .authenticationEntryPoint((req, res, e) -> write(res, json, HttpServletResponse.SC_UNAUTHORIZED, ErrorBody.of("로그인이 필요합니다.")))
                .accessDeniedHandler((req, res, e) -> write(res, json, HttpServletResponse.SC_FORBIDDEN,
                    e instanceof org.springframework.security.web.csrf.CsrfException
                        ? ErrorBody.of("보안 토큰이 맞지 않습니다. 새로고침한 뒤 다시 시도하세요.", "csrf-invalid")
                        : ErrorBody.of("권한이 없습니다."))));
        return http.build();
    }

    private static void write(HttpServletResponse res, ObjectMapper json, int status, ErrorBody body) throws IOException {
        res.setStatus(status);
        res.setContentType(MediaType.APPLICATION_JSON_VALUE);
        res.setCharacterEncoding("UTF-8");
        json.writeValue(res.getOutputStream(), body);
    }
}
