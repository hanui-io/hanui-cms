package io.hanui.cms.file;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** 운영 설정(시험 예외 없음)에서 내부망·http 주소는 막힌다 — 허용 도메인으로 등록해도 */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ImportSsrfTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    void 내부망_주소는_허용_도메인이어도_거부() throws Exception {
        jdbc.update("UPDATE site_settings SET image_import_domains = '[\"localhost\",\"127.0.0.1\",\"169.254.169.254\",\"0x7f.1\"]'::jsonb WHERE id = 1");
        MockHttpSession s = (MockHttpSession) mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"admin\",\"password\":\"admin1234!\"}")).andReturn().getRequest().getSession(false);
        for (String url : new String[] {"https://localhost/a.png", "https://127.0.0.1/a.png", "https://169.254.169.254/latest/meta-data"}) {
            mvc.perform(post("/api/admin/files/import").with(csrf()).session(s).contentType(MediaType.APPLICATION_JSON).content("{\"url\":\"" + url + "\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("내부망 주소의 이미지는 가져올 수 없습니다."));
        }
        mvc.perform(post("/api/admin/files/import").with(csrf()).session(s).contentType(MediaType.APPLICATION_JSON).content("{\"url\":\"http://127.0.0.1/a.png\"}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("https 주소의 이미지만 가져올 수 있습니다."));
    }
}
