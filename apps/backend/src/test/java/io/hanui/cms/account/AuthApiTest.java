package io.hanui.cms.account;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThan;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/** 로그인·세션·계정 관리 — 계약과 mock 계약 테스트의 시나리오를 실제 서버로 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthApiTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    private MockHttpSession login(String username, String password) throws Exception {
        MvcResult result = mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new Login(username, password))))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.token").doesNotExist())
            .andReturn();
        return (MockHttpSession) result.getRequest().getSession(false);
    }

    private record Login(String username, String password) {}

    private JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    @Test
    void 로그인_성공_실패_현재_사용자_로그아웃() throws Exception {
        mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"admin\",\"password\":\"wrong\"}"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.message").value("아이디 또는 비밀번호가 올바르지 않습니다."));
        MockHttpSession session = login("admin", "admin1234!");
        mvc.perform(get("/api/admin/auth/me").session(session))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.username").value("admin"))
            .andExpect(jsonPath("$.role").value("admin"))
            .andExpect(jsonPath("$.mustChangePassword").doesNotExist());
        mvc.perform(get("/api/admin/content-policy").session(session)).andExpect(jsonPath("$.style").value("limited"));
        mvc.perform(post("/api/admin/auth/logout").with(csrf()).session(session)).andExpect(status().isNoContent());
        mvc.perform(get("/api/admin/auth/me").session(session)).andExpect(status().isUnauthorized());
    }

    @Test
    void 없는_아이디도_5번_실패하면_같은_잠금_429() throws Exception {
        String nobody = "nobody" + UUID.randomUUID().toString().substring(0, 6);
        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"" + nobody + "\",\"password\":\"x\"}"))
                .andExpect(status().isUnauthorized());
        }
        mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + nobody + "\",\"password\":\"x\"}"))
            .andExpect(status().isTooManyRequests())
            .andExpect(jsonPath("$.code").value("login-locked"))
            .andExpect(header().string("Retry-After", org.hamcrest.Matchers.matchesPattern("\\d+")));
    }

    @Test
    void 담당자는_계정_관리_403() throws Exception {
        MockHttpSession editor = login("editor", "editor1234!");
        mvc.perform(get("/api/admin/users").session(editor)).andExpect(status().isForbidden()).andExpect(jsonPath("$.message").exists());
    }

    @Test
    void 계정_발급_임시_비밀번호_변경_초기화_세션_끊기() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        String username = "staff" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        // 입력 오류는 400 fieldErrors
        mvc.perform(post("/api/admin/users").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content("{\"username\":\"A\",\"name\":\"\",\"role\":\"boss\"}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.username").exists())
            .andExpect(jsonPath("$.fieldErrors.role").exists());
        MvcResult created = mvc.perform(post("/api/admin/users").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\",\"name\":\"새 담당자\",\"role\":\"editor\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.account.mustChangePassword").value(true))
            .andReturn();
        long id = body(created).at("/account/id").asLong();
        String temp = body(created).get("temporaryPassword").asText();
        // 같은 아이디는 400
        mvc.perform(post("/api/admin/users").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"" + username + "\",\"name\":\"중복\",\"role\":\"editor\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.username").value("이미 사용 중인 아이디입니다."));

        // 임시 비밀번호로 로그인 → 다른 API는 403 password-change-required, 내 정보는 됨
        MockHttpSession staff = login(username, temp);
        mvc.perform(get("/api/admin/auth/me").session(staff)).andExpect(jsonPath("$.mustChangePassword").value(true));
        mvc.perform(get("/api/admin/users").session(staff)).andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("password-change-required"));
        // 비밀번호 규칙 위반 400, 맞으면 바뀌고 같은 세션은 이어 간다
        mvc.perform(post("/api/admin/account/password").with(csrf()).session(staff).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"" + temp + "\",\"newPassword\":\"short\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.newPassword").exists());
        MvcResult changed = mvc.perform(post("/api/admin/account/password").with(csrf()).session(staff).contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\":\"" + temp + "\",\"newPassword\":\"Newpass12!\"}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.user.mustChangePassword").doesNotExist()).andReturn();
        MockHttpSession staffAfter = (MockHttpSession) changed.getRequest().getSession(false);
        mvc.perform(get("/api/admin/content-policy").session(staffAfter)).andExpect(status().isOk());

        // 관리자가 초기화하면 그 사람의 기존 세션은 끊긴다
        MvcResult account = mvc.perform(get("/api/admin/users/" + id).session(admin)).andExpect(status().isOk()).andReturn();
        int version = body(account).get("version").asInt();
        mvc.perform(post("/api/admin/users/" + id + "/reset-password").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content("{\"version\":" + (version + 9) + "}"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("version-conflict"));
        mvc.perform(post("/api/admin/users/" + id + "/reset-password").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content("{\"version\":" + version + "}"))
            .andExpect(status().isOk()).andExpect(jsonPath("$.temporaryPassword").exists());
        mvc.perform(get("/api/admin/auth/me").session(staffAfter))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.message").value(containsString("다시 로그인")));
    }

    @Test
    void 마지막_관리자_보호와_본인_대상_막기() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        MvcResult list = mvc.perform(get("/api/admin/users").session(admin)).andExpect(status().isOk())
            .andExpect(jsonPath("$.length()", greaterThan(1))).andReturn();
        JsonNode me = null;
        for (JsonNode a : body(list)) if ("admin".equals(a.get("username").asText())) me = a;
        long id = me.get("id").asLong();
        int version = me.get("version").asInt();
        mvc.perform(put("/api/admin/users/" + id).with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"김관리\",\"role\":\"editor\",\"active\":true,\"version\":" + version + "}"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("last-admin"));
        mvc.perform(put("/api/admin/users/" + id).with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"김관리\",\"role\":\"admin\",\"active\":false,\"version\":" + version + "}"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("self-action"));
        mvc.perform(post("/api/admin/users/" + id + "/reset-password").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content("{\"version\":" + version + "}"))
            .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("self-action"));
        mvc.perform(get("/api/admin/users/999999").session(admin)).andExpect(status().isNotFound());
    }
}
