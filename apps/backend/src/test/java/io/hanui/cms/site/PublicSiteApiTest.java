package io.hanui.cms.site;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** 계약 GET /api/public/site — 처음 데이터(가상 기관)가 계약 모양대로 나오는지, 오류는 ErrorBody인지 */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PublicSiteApiTest {

    @Autowired
    private MockMvc mvc;

    @Test
    void 공개_기관_정보는_계약_모양이고_빈_선택_칸은_뺀다() throws Exception {
        mvc.perform(get("/api/public/site"))
            .andExpect(status().isOk())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
            .andExpect(jsonPath("$.name").value("한울진흥원(가상)"))
            .andExpect(jsonPath("$.contacts[0].title").value("대표전화 000-0000-0000"))
            .andExpect(jsonPath("$.contacts[0].note").value("(평일 09시~18시)"))
            .andExpect(jsonPath("$.contacts[1].title").value("팩스 000-0000-0001"))
            .andExpect(jsonPath("$.contacts[1].note").doesNotExist())
            .andExpect(jsonPath("$.sns").isArray())
            .andExpect(jsonPath("$.logoSrc").doesNotExist())
            .andExpect(jsonPath("$.identifier").doesNotExist())
            .andExpect(jsonPath("$.siteCssUrl").doesNotExist());
    }

    @Test
    void 관리자_API는_로그인_없이_401_ErrorBody() throws Exception {
        mvc.perform(get("/api/admin/auth/me"))
            .andExpect(status().isUnauthorized())
            .andExpect(jsonPath("$.message").exists());
    }

    @Test
    void CSRF_토큰_없는_쓰기_요청은_403_csrf_invalid() throws Exception {
        mvc.perform(post("/api/admin/auth/login").contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isForbidden())
            .andExpect(jsonPath("$.code").value("csrf-invalid"));
    }

    @Test
    void 없는_경로는_404_ErrorBody() throws Exception {
        mvc.perform(get("/api/public/없는-경로"))
            .andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").exists());
    }
}
