package io.hanui.cms.rules;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** 도우미가 꺼져 있으면 503 + 다시 시도 안내 (정리하지 않은 본문을 저장하지 않는다), 상태 확인은 DEGRADED */
@SpringBootTest(properties = "hanui.rules.url=http://127.0.0.1:9")
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class RulesDownTest {

    @Autowired
    private MockMvc mvc;

    @Test
    void 도우미가_없으면_503() throws Exception {
        MockHttpSession admin = (MockHttpSession) mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"admin\",\"password\":\"admin1234!\"}")).andReturn().getRequest().getSession(false);
        mvc.perform(post("/api/admin/posts").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"boardKey\":\"notices\",\"title\":\"x\",\"pinned\":false,\"bodyHtml\":\"<p>x</p>\",\"attachments\":[]}"))
            .andExpect(status().isServiceUnavailable())
            .andExpect(header().string("Retry-After", "30"))
            .andExpect(jsonPath("$.message").value("본문 정리 기능을 잠시 쓸 수 없습니다. 잠시 후 다시 시도해 주세요."));
        // 로그인·공개 조회는 되므로 서버 전체를 내리지 않는다 — DEGRADED(200)
        mvc.perform(get("/actuator/health")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("DEGRADED"));
    }
}
