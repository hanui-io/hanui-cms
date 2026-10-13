package io.hanui.cms.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/** 변경 기록 — 계약 "변경 기록"·listAudit·deleteAuditNotAllowed */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuditApiTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcTemplate jdbc;

    private MvcResult loginRaw(String username, String password) throws Exception {
        return mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(new Login(username, password)))).andReturn();
    }

    private MockHttpSession login(String username, String password) throws Exception {
        MvcResult r = loginRaw(username, password);
        assertThat(r.getResponse().getStatus()).isEqualTo(200);
        return (MockHttpSession) r.getRequest().getSession(false);
    }

    private record Login(String username, String password) {}

    private JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    private JsonNode audit(MockHttpSession admin, String query) throws Exception {
        return body(mvc.perform(get("/api/admin/audit" + query).session(admin)).andExpect(status().isOk()).andReturn());
    }

    private static List<JsonNode> items(JsonNode page) {
        List<JsonNode> list = new ArrayList<>();
        page.get("items").forEach(list::add);
        return list;
    }

    /** 이 테스트가 만든 편집 계정 (임시 비밀번호를 바꿔 바로 쓸 수 있게) */
    private String editor(MockHttpSession admin, String password) throws Exception {
        String username = "a" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        JsonNode created = body(mvc.perform(post("/api/admin/users").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\",\"name\":\"기록 시험\",\"role\":\"editor\"}"))
            .andExpect(status().isCreated()).andReturn());
        MockHttpSession staff = login(username, created.get("temporaryPassword").asText());
        mvc.perform(post("/api/admin/account/password").with(csrf()).session(staff).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"" + created.get("temporaryPassword").asText() + "\",\"newPassword\":\"" + password + "\"}"))
            .andExpect(status().isOk());
        return username;
    }

    @Test
    void 로그인_성공_실패_잠김과_로그아웃이_남는다_없는_아이디는_입력값을_남기지_않는다() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        String username = editor(admin, "Audit1234!");
        assertThat(loginRaw(username, "wrong").getResponse().getStatus()).isEqualTo(401);
        String typo = "Secret" + UUID.randomUUID().toString().substring(0, 6); // 아이디 칸에 비밀번호를 잘못 넣은 경우
        assertThat(loginRaw(typo, "x").getResponse().getStatus()).isEqualTo(401);
        MockHttpSession staff = login(username, "Audit1234!");
        mvc.perform(post("/api/admin/auth/logout").with(csrf()).session(staff)).andExpect(status().isNoContent());

        List<JsonNode> mine = items(audit(admin, "?category=auth&actor=" + username));
        List<String> actions = mine.stream().map(e -> e.get("action").asText()).toList();
        assertThat(actions).startsWith("logout", "login", "login.failed"); // 최신순
        JsonNode failed = mine.get(2);
        assertThat(failed.get("result").asText()).isEqualTo("failure");
        assertThat(failed.get("actor").get("username").asText()).isEqualTo(username);
        assertThat(failed.get("ip").asText()).isNotBlank();

        JsonNode page = audit(admin, "?category=auth&result=failure&size=100");
        assertThat(page.toString()).doesNotContain(typo);
        assertThat(items(page)).anyMatch(e -> e.get("actor").get("username").asText().equals("(등록되지 않은 아이디)"));
    }

    @Test
    void 계정_발급_변경_초기화가_대상과_바뀐_내용으로_남고_비밀번호는_남지_않는다() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        String username = "b" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        JsonNode created = body(mvc.perform(post("/api/admin/users").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\",\"name\":\"변경 전\",\"role\":\"editor\"}"))
            .andExpect(status().isCreated()).andReturn());
        long id = created.get("account").get("id").asLong();
        JsonNode updated = body(mvc.perform(put("/api/admin/users/" + id).with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"변경 후\",\"role\":\"editor\",\"active\":false,\"version\":" + created.get("account").get("version").asInt() + "}"))
            .andExpect(status().isOk()).andReturn());
        JsonNode reset = body(mvc.perform(post("/api/admin/users/" + id + "/reset-password").with(csrf()).session(admin)
                .contentType(MediaType.APPLICATION_JSON).content("{\"version\":" + updated.get("version").asInt() + "}"))
            .andExpect(status().isOk()).andReturn());
        // 실패한 쓰기(409)는 남기지 않는다
        mvc.perform(put("/api/admin/users/" + id).with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"x\",\"role\":\"editor\",\"active\":true,\"version\":0}"))
            .andExpect(status().isConflict());

        JsonNode page = audit(admin, "?category=account&size=100");
        List<JsonNode> mine = items(page).stream().filter(e -> e.has("target") && e.get("target").get("id").asText().equals(String.valueOf(id))).toList();
        assertThat(mine.stream().map(e -> e.get("action").asText()).toList())
            .containsExactly("account.reset-password", "account.update", "account.create");
        assertThat(mine.get(1).get("detail").asText()).isEqualTo("이름: 변경 전 → 변경 후, 사용: 사용 중 → 사용 중지");
        assertThat(mine.get(1).get("target").get("label").asText()).isEqualTo("변경 후 (" + username + ")");
        assertThat(mine.get(2).get("actor").get("username").asText()).isEqualTo("admin");
        assertThat(page.toString()).doesNotContain(created.get("temporaryPassword").asText(), reset.get("temporaryPassword").asText());
    }

    @Test
    void 권한_없는_요청은_거부로_남고_CSRF_오류는_남지_않는다() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        String username = editor(admin, "Audit1234!");
        MockHttpSession staff = login(username, "Audit1234!");
        mvc.perform(get("/api/admin/audit").session(staff)).andExpect(status().isForbidden());
        mvc.perform(post("/api/admin/users").session(staff).contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("csrf-invalid"));

        List<JsonNode> denied = items(audit(admin, "?category=denied&actor=" + username));
        assertThat(denied).hasSize(1);
        assertThat(denied.get(0).get("action").asText()).isEqualTo("access.denied");
        assertThat(denied.get(0).get("result").asText()).isEqualTo("denied");
        assertThat(denied.get(0).get("target").get("label").asText()).isEqualTo("GET /api/admin/audit");
    }

    @Test
    void 조회_조건_페이지_빈_수행자는_null() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        String today = LocalDate.now(ZoneId.of("Asia/Seoul")).toString();
        String tomorrow = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(1).toString();
        JsonNode page = audit(admin, "?from=" + today + "&to=" + today + "&size=1");
        assertThat(page.get("size").asInt()).isEqualTo(1);
        assertThat(page.get("total").asLong()).isGreaterThan(0);
        assertThat(page.get("totalPages").asLong()).isEqualTo(page.get("total").asLong());
        assertThat(audit(admin, "?from=" + tomorrow).get("total").asLong()).isZero();
        assertThat(audit(admin, "?size=1000").get("size").asInt()).isEqualTo(100);
        for (JsonNode e : items(audit(admin, "?result=success&size=100"))) assertThat(e.get("result").asText()).isEqualTo("success");
        mvc.perform(get("/api/admin/audit?category=nope").session(admin)).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.category").exists());
        mvc.perform(get("/api/admin/audit?from=2026-13-40").session(admin)).andExpect(status().isBadRequest());
        // 수행자 없는 기록은 actor: null (칸은 있음) — 기록은 DB에 직접 (로그인 전 요청 흉내)
        jdbc.update("INSERT INTO audit_events (action, result, detail) VALUES ('login.failed', 'failure', 'null-actor')");
        JsonNode first = items(audit(admin, "?category=auth&result=failure")).get(0);
        assertThat(first.has("actor")).isTrue();
        assertThat(first.get("actor").isNull()).isTrue();
    }

    @Test
    void 고치거나_지울_수_없다_API는_405_DB는_트리거가_막는다() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        mvc.perform(delete("/api/admin/audit").with(csrf()).session(admin)).andExpect(status().isMethodNotAllowed())
            .andExpect(jsonPath("$.message").value("변경 기록은 고치거나 지울 수 없습니다."));
        mvc.perform(get("/api/admin/audit/1").session(admin)).andExpect(status().isMethodNotAllowed());
        mvc.perform(put("/api/admin/audit/1").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isMethodNotAllowed());
        assertThatThrownBy(() -> jdbc.update("UPDATE audit_events SET detail = 'x'")).hasMessageContaining("고치거나 지울 수 없습니다");
        assertThatThrownBy(() -> jdbc.update("DELETE FROM audit_events")).hasMessageContaining("고치거나 지울 수 없습니다");
        assertThatThrownBy(() -> jdbc.execute("TRUNCATE audit_events")).hasMessageContaining("고치거나 지울 수 없습니다");
    }
}
