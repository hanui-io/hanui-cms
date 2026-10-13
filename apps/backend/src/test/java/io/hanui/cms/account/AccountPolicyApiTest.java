package io.hanui.cms.account;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** 계정 정책 (decisions.md 2026-10-13): 동시 로그인 끊기, 비밀번호 주기, 90일 미접속, 임시 비밀번호 72시간, 직전 접속 */
@SpringBootTest
@Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AccountPolicyApiTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcTemplate db;

    @AfterEach
    void resetPolicy() {
        db.update("UPDATE site_settings SET password_max_age_days = 90, password_expiry_action = 'notice' WHERE id = 1");
    }

    private ResultActions tryLogin(String username, String password) throws Exception {
        return mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}"));
    }

    private MockHttpSession login(String username, String password) throws Exception {
        return (MockHttpSession) tryLogin(username, password).andExpect(status().isOk()).andReturn().getRequest().getSession(false);
    }

    /** 새 담당자 계정(임시 비밀번호를 바로 바꿔 둔 상태) */
    private String newEditor(String password) throws Exception {
        String username = "pol" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        MockHttpSession admin = login("admin", "admin1234!");
        var created = mvc.perform(post("/api/admin/users").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + username + "\",\"name\":\"정책\",\"role\":\"editor\"}")).andReturn();
        String temp = json.readTree(created.getResponse().getContentAsString()).get("temporaryPassword").asText();
        MockHttpSession s = login(username, temp);
        mvc.perform(post("/api/admin/account/password").with(csrf()).session(s).contentType(MediaType.APPLICATION_JSON)
            .content("{\"currentPassword\":\"" + temp + "\",\"newPassword\":\"" + password + "\"}")).andExpect(status().isOk());
        return username;
    }

    @Test
    void 새_로그인은_이전_세션을_끊고_직전_접속을_보여_준다() throws Exception {
        String user = newEditor("Policy123!");
        MockHttpSession first = login(user, "Policy123!");
        MockHttpSession second = login(user, "Policy123!");
        mvc.perform(get("/api/admin/auth/me").session(first))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.message").value("다른 곳에서 같은 계정으로 로그인해 로그아웃됐습니다."));
        mvc.perform(get("/api/admin/auth/me").session(second))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.previousLogin.at").exists())
            .andExpect(jsonPath("$.previousLogin.ip").value("127.0.0.1"));
    }

    @Test
    void 임시_비밀번호는_72시간이_지나면_못_쓴다() throws Exception {
        String username = "tmp" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        MockHttpSession admin = login("admin", "admin1234!");
        var created = mvc.perform(post("/api/admin/users").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + username + "\",\"name\":\"기한\",\"role\":\"editor\"}")).andReturn();
        String temp = json.readTree(created.getResponse().getContentAsString()).get("temporaryPassword").asText();
        db.update("UPDATE admin_users SET temp_password_expires_at = now() - interval '1 hour' WHERE username = ?", username);
        tryLogin(username, temp).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("temp-password-expired"));
        // 변경 기록: 계정 상태로 거부(login.inactive·denied), 이유는 detail
        mvc.perform(get("/api/admin/audit?category=auth&actor=" + username).session(admin))
            .andExpect(jsonPath("$.items[0].action").value("login.inactive"))
            .andExpect(jsonPath("$.items[0].result").value("denied"))
            .andExpect(jsonPath("$.items[0].detail").value("임시 비밀번호 사용 기간(72시간) 지남"));
    }

    @Test
    void 구십일_미접속이면_사용_중지되고_관리자가_다시_켤_수_있다() throws Exception {
        String user = newEditor("Policy123!");
        db.update("UPDATE admin_users SET activity_at = now() - interval '91 days' WHERE username = ?", user);
        tryLogin(user, "Policy123!").andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("account-dormant"));
        // 비밀번호가 틀리면 상태를 알리지 않는다
        tryLogin(user, "Wrong1234!x").andExpect(status().isUnauthorized());
        // 관리자가 다시 사용으로 바꾸면 로그인된다
        var row = db.queryForMap("SELECT id, version FROM admin_users WHERE username = ?", user);
        MockHttpSession admin = login("admin", "admin1234!");
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/admin/users/" + row.get("id")).with(csrf()).session(admin)
                .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"정책\",\"role\":\"editor\",\"active\":true,\"version\":" + row.get("version") + "}"))
            .andExpect(status().isOk());
        tryLogin(user, "Policy123!").andExpect(status().isOk());
    }

    @Test
    void 비밀번호_주기_안내와_강제() throws Exception {
        String user = newEditor("Policy123!");
        db.update("UPDATE admin_users SET password_changed_at = now() - interval '100 days' WHERE username = ?", user);
        MockHttpSession s = login(user, "Policy123!");
        mvc.perform(get("/api/admin/auth/me").session(s))
            .andExpect(jsonPath("$.passwordChangeRecommended").value(true))
            .andExpect(jsonPath("$.mustChangePassword").doesNotExist());
        db.update("UPDATE site_settings SET password_expiry_action = 'force' WHERE id = 1");
        mvc.perform(get("/api/admin/auth/me").session(s)).andExpect(jsonPath("$.mustChangePassword").value(true));
        mvc.perform(get("/api/admin/users").session(s)).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("password-change-required"));
        db.update("UPDATE site_settings SET password_max_age_days = 0 WHERE id = 1");
        mvc.perform(get("/api/admin/auth/me").session(s))
            .andExpect(jsonPath("$.mustChangePassword").doesNotExist())
            .andExpect(jsonPath("$.passwordChangeRecommended").doesNotExist());
    }
}
