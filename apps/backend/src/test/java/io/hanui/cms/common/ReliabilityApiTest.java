package io.hanui.cms.common;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.jdbc.CannotGetJdbcConnectionException;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 신뢰성·보안 기본 (GS 시험에서 흔히 보는 것): 비정상 입력에 서버 오류(5xx)·멈춤 없이 알맞은 오류 본문,
 * 요청 크기 제한, DB 장애 503, 보안 헤더, 상태 확인 주소.
 */
@SpringBootTest
@Import({io.hanui.cms.CleanDatabaseConfig.class, ReliabilityApiTest.DbDown.class})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ReliabilityApiTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    /** DB 연결 실패를 흉내 내는 시험용 주소 */
    @TestConfiguration
    @RestController
    static class DbDown {
        @GetMapping("/api/public/test-db-down")
        public String down() {
            throw new CannotGetJdbcConnectionException("시험: 연결 실패");
        }
    }

    private MockHttpSession admin() throws Exception {
        MvcResult r = mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"admin\",\"password\":\"admin1234!\"}")).andExpect(status().isOk()).andReturn();
        return (MockHttpSession) r.getRequest().getSession(false);
    }

    private static final String LONG = "가".repeat(100_000);
    /** 깨진 JSON, 다른 모양, 다른 형식의 값, 아주 긴 값, 제어 문자 */
    private static final List<String> BAD_BODIES = List.of(
        "", "{", "[]", "null", "\"text\"", "{\"username\":123,\"password\":true}", "{\"username\":[1],\"name\":{},\"role\":5,\"version\":\"x\"}",
        "{\"username\":\"" + LONG + "\",\"password\":\"" + LONG + "\",\"name\":\"" + LONG + "\"}",
        "{\"username\":\"a\\u0000b\",\"name\":\"\\u202e\\ud800\",\"role\":\"admin\",\"active\":\"yes\",\"version\":1.5}",
        "{\"version\":99999999999999999999,\"active\":null}");

    private record Call(HttpMethod method, String path) {}

    @Test
    void 비정상_입력에도_서버_오류_없이_오류_본문으로_답한다() throws Exception {
        MockHttpSession session = admin();
        List<Call> calls = List.of(
            new Call(HttpMethod.POST, "/api/admin/users"),
            new Call(HttpMethod.PUT, "/api/admin/users/1"),
            new Call(HttpMethod.PUT, "/api/admin/users/abc"),
            new Call(HttpMethod.POST, "/api/admin/users/1/reset-password"),
            new Call(HttpMethod.POST, "/api/admin/account/password"),
            new Call(HttpMethod.POST, "/api/admin/auth/login"),
            new Call(HttpMethod.POST, "/api/admin/boards"),
            new Call(HttpMethod.PUT, "/api/admin/boards/notices"),
            new Call(HttpMethod.PUT, "/api/admin/boards/%2e%2e"),
            new Call(HttpMethod.POST, "/api/admin/posts"),
            new Call(HttpMethod.PUT, "/api/admin/posts/1"),
            new Call(HttpMethod.POST, "/api/admin/posts/1/publish"),
            new Call(HttpMethod.POST, "/api/admin/posts/abc/publish"),
            new Call(HttpMethod.POST, "/api/admin/pages"),
            new Call(HttpMethod.PUT, "/api/admin/pages/1"),
            new Call(HttpMethod.POST, "/api/admin/pages/1/publish"),
            new Call(HttpMethod.PUT, "/api/admin/menu"),
            new Call(HttpMethod.PUT, "/api/admin/settings"),
            new Call(HttpMethod.PUT, "/api/admin/site-css"),
            new Call(HttpMethod.POST, "/api/admin/site-css/restore"));
        for (Call c : calls) {
            for (String body : BAD_BODIES) {
                MvcResult r = mvc.perform(request(c.method(), c.path()).with(csrf()).session(session)
                    .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn();
                int code = r.getResponse().getStatus();
                assertThat(code).as("%s %s ← %s", c.method(), c.path(), body.length() > 60 ? body.substring(0, 60) : body).isBetween(200, 499);
                if (code >= 400) {
                    JsonNode error = json.readTree(r.getResponse().getContentAsString());
                    assertThat(error.path("message").asText()).as("%s %s 오류 문구", c.method(), c.path()).isNotBlank();
                }
            }
        }
        // 비밀번호 변경을 여러 번 틀려 세션이 끊길 수 있으니 새로 로그인해 조회도 확인
        MockHttpSession again = admin();
        for (String path : List.of("/api/public/boards/notices/posts?page=abc", "/api/public/boards/notices/posts?size=0", "/api/admin/posts?size=-1&page=-3",
                "/api/public/boards/notices/posts/99999999999999999999", "/api/admin/posts/1/preview")) {
            int code = mvc.perform(get(java.net.URI.create(path)).session(again)).andReturn().getResponse().getStatus();
            assertThat(code).as(path).isBetween(200, 499);
        }
        for (String q : List.of("?page=abc", "?size=-5", "?from=어제", "?to=2026-02-30", "?category=%00", "?actor=" + "%25".repeat(500))) {
            int code = mvc.perform(get(java.net.URI.create("/api/admin/audit" + q.replace("어제", "%EC%96%B4%EC%A0%9C"))).session(again)).andReturn().getResponse().getStatus();
            assertThat(code).as("audit %s", q).isBetween(200, 499);
        }
        // JsonNode로 받는 본문(메뉴·본문 CSS)도 NUL은 400 — 올바른 버전으로 보내 확인
        for (String[] c : new String[][] {{"/api/admin/menu", "groups", "[{\"id\":\"g\",\"label\":\"a\\u0000b\",\"items\":[]}]"},
            {"/api/admin/site-css", "sources", "[{\"name\":\"a.css\",\"css\":\"p{}\\u0000\"}]"}}) {
            JsonNode cur = json.readTree(mvc.perform(get(c[0]).session(again)).andReturn().getResponse().getContentAsString());
            String bodyNul = "{\"" + c[1] + "\":" + c[2] + ",\"remBase\":16,\"wrapper\":\"\",\"assets\":{},\"version\":" + cur.get("version").asInt() + "}";
            mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put(c[0]).with(csrf()).session(again)
                .contentType(MediaType.APPLICATION_JSON).content(bodyNul)).andExpect(status().isBadRequest());
        }
        // NUL(\u0000) 글자는 DB가 저장하지 못한다 — 본문·주소 어디에 있어도 400
        mvc.perform(get(java.net.URI.create("/api/admin/audit?actor=a%00b")).session(again)).andExpect(status().isBadRequest());
        mvc.perform(post("/api/admin/users").with(csrf()).session(again).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"nul1\",\"name\":\"이름\\u0000\",\"role\":\"editor\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("요청 형식이 올바르지 않습니다."));
        mvc.perform(get("/api/admin/users/99999999999999999999").session(again)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/users/999999").session(again)).andExpect(status().isNotFound()).andExpect(jsonPath("$.message").exists());
    }

    @Test
    void 공개_경로의_쓰기_요청은_CSRF를_확인한다() throws Exception {
        mvc.perform(post("/api/public/site").contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("csrf-invalid"));
    }

    @Test
    void 요청_본문은_6MB까지() throws Exception {
        String big = "{\"username\":\"" + "a".repeat(6 * 1024 * 1024) + "\"}";
        mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON).content(big))
            .andExpect(status().isPayloadTooLarge())
            .andExpect(jsonPath("$.message").value("요청 내용이 너무 큽니다."));
    }

    @Test
    void DB를_쓸_수_없으면_503과_다시_시도_안내() throws Exception {
        mvc.perform(get("/api/public/test-db-down"))
            .andExpect(status().isServiceUnavailable())
            .andExpect(header().string("Retry-After", "30"))
            .andExpect(jsonPath("$.message").value("일시적으로 서비스를 이용할 수 없습니다. 잠시 후 다시 시도해 주세요."));
    }

    @Test
    void 보안_헤더() throws Exception {
        mvc.perform(get("/api/public/site"))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"))
            .andExpect(header().string("X-Content-Type-Options", "nosniff"))
            .andExpect(header().string("X-Frame-Options", "DENY"))
            .andExpect(header().string("Referrer-Policy", "no-referrer"));
        mvc.perform(get("/api/admin/auth/me").session(admin()))
            .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")));
    }

    @Test
    void 상태_확인은_UP_DOWN만_보이고_다른_관리_기능은_닫혀_있다() throws Exception {
        MvcResult r = mvc.perform(get("/actuator/health")).andExpect(status().isOk()).andReturn();
        JsonNode body = json.readTree(r.getResponse().getContentAsString());
        assertThat(body.get("status").asText()).isEqualTo("UP");
        assertThat(body.has("components")).isFalse();
        for (String path : List.of("/actuator/env", "/actuator/beans", "/actuator/heapdump", "/actuator/loggers")) {
            assertThat(mvc.perform(get(path)).andReturn().getResponse().getStatus()).as(path).isEqualTo(404);
        }
    }
}
