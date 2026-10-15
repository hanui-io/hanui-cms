package io.hanui.cms.site;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/** 사이트 설정 — 계약 getSettings·saveSettings, 공개 기관 정보·본문 정리 규칙 반영 (시험마다 원래 설정으로 되돌린다) */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SettingsApiTest {

    static final byte[] PNG = java.util.HexFormat.of().parseHex("89504e470d0a1a0a0000000d4948445200000001000000010806000000");

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    private MockHttpSession admin;
    private JsonNode original;

    private MockHttpSession login(String u, String p) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + u + "\",\"password\":\"" + p + "\"}")).andExpect(status().isOk()).andReturn().getRequest().getSession(false);
    }

    private JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    private JsonNode settings() throws Exception {
        return body(mvc.perform(get("/api/admin/settings").session(admin)).andExpect(status().isOk()).andReturn());
    }

    private ResultActions save(ObjectNode n) throws Exception {
        return mvc.perform(put("/api/admin/settings").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(n.toString()));
    }

    /** 지금 설정을 요청 모양으로 (로고는 {id}만) */
    private ObjectNode input(JsonNode s) {
        ObjectNode n = s.deepCopy();
        n.remove("updatedAt");
        n.remove("updatedBy");
        if (!s.get("logo").isNull()) n.putObject("logo").put("id", s.get("logo").get("id").asText());
        return n;
    }

    @BeforeEach
    void setUp() throws Exception {
        admin = login("admin", "admin1234!");
        original = settings();
    }

    @AfterEach
    void restore() throws Exception {
        ObjectNode back = input(original);
        back.put("version", settings().get("version").asInt());
        save(back).andExpect(status().isOk());
    }

    @Test
    void 조회는_모든_칸_로고_null_담당자는_403() throws Exception {
        assertThat(original.has("logo")).isTrue();
        assertThat(original.get("name").asText()).isEqualTo("한울진흥원(가상)");
        for (String k : new String[] {"address", "phone", "hours", "fax", "copyright", "identifier", "sns", "contentStyle", "imageImportDomains",
            "passwordMaxAgeDays", "passwordExpiryAction", "version", "updatedAt", "updatedBy"}) {
            assertThat(original.has(k)).as(k).isTrue();
        }
        MockHttpSession editor = login("editor", "editor1234!");
        mvc.perform(get("/api/admin/settings").session(editor)).andExpect(status().isForbidden()).andExpect(jsonPath("$.message").value("사이트 설정 권한이 없습니다."));
    }

    @Test
    void 저장은_정리하고_비밀번호_칸은_빼면_유지_공개_정보에_반영() throws Exception {
        ObjectNode n = input(original);
        n.put("name", "  새 기관명  ").put("fax", "").put("identifier", "기관 식별");
        n.putArray("imageImportDomains").add(" Seoul.GO.kr ").add("").add("busan.go.kr");
        n.putArray("sns").addObject().put("kind", "youtube").put("url", " https://youtube.com/@hanul ");
        n.remove("passwordMaxAgeDays");
        n.remove("passwordExpiryAction");
        JsonNode saved = body(save(n).andExpect(status().isOk()).andReturn());
        assertThat(saved.get("name").asText()).isEqualTo("새 기관명");
        assertThat(saved.get("imageImportDomains").toString()).isEqualTo("[\"seoul.go.kr\",\"busan.go.kr\"]");
        assertThat(saved.get("sns").get(0).get("url").asText()).isEqualTo("https://youtube.com/@hanul");
        assertThat(saved.get("passwordMaxAgeDays").asInt()).isEqualTo(original.get("passwordMaxAgeDays").asInt());
        assertThat(saved.get("version").asInt()).isEqualTo(original.get("version").asInt() + 1);
        JsonNode pub = body(mvc.perform(get("/api/public/site")).andReturn());
        assertThat(pub.get("name").asText()).isEqualTo("새 기관명");
        assertThat(pub.get("identifier").asText()).isEqualTo("기관 식별");
        assertThat(pub.get("contacts").size()).isEqualTo(1); // 팩스 없음
        assertThat(pub.get("sns").get(0).get("label").asText()).isEqualTo("유튜브");
        JsonNode audit = body(mvc.perform(get("/api/admin/audit?category=settings&size=3").session(admin)).andReturn());
        assertThat(audit.get("items").get(0).get("action").asText()).isEqualTo("settings.save");
        assertThat(audit.get("items").get(0).get("detail").asText()).isEqualTo("바뀐 칸: 기관명, 팩스, 기관 식별 문구, SNS, 가져올 도메인");
    }

    @Test
    void 검증_버전_충돌() throws Exception {
        ObjectNode stale = input(original);
        stale.put("version", original.get("version").asInt() - 1);
        save(stale).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("version-conflict"));
        ObjectNode bad = input(original);
        bad.put("name", "").put("phone", "02)12").put("contentStyle", "loose").put("passwordMaxAgeDays", "90");
        bad.putArray("sns").addObject().put("kind", "tiktok").put("url", "https://t.com");
        save(bad).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.name").value("기관명을 입력하세요."))
            .andExpect(jsonPath("$.fieldErrors.phone").exists())
            .andExpect(jsonPath("$.fieldErrors.contentStyle").value("본문 style 정책을 선택하세요."))
            .andExpect(jsonPath("$.fieldErrors.passwordMaxAgeDays").exists())
            .andExpect(jsonPath("$.fieldErrors['sns-0']").value("SNS 종류를 선택하세요."));
        // 올바른 버전 + NUL 글자(이름·SNS 주소·중첩 키) → 서버 오류 없이 400 (독립 검토 High)
        ObjectNode nul = input(original);
        nul.put("name", "한울\u0000진흥원");
        save(nul).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("요청 형식이 올바르지 않습니다."));
        ObjectNode nulKey = input(original);
        nulKey.putObject("logo").put("\u0000", "x");
        save(nulKey).andExpect(status().isBadRequest());
        ObjectNode noVersion = input(original);
        noVersion.remove("version");
        save(noVersion).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.version").exists());
    }

    @Test
    void 로고는_올린_이미지만_공개_파일이_된다() throws Exception {
        String pdf = body(mvc.perform(multipart("/api/admin/files").file(new MockMultipartFile("file", "a.pdf", "application/pdf", "%PDF-1.7\n".getBytes()))
            .with(csrf()).session(admin)).andExpect(status().isCreated()).andReturn()).get("id").asText();
        ObjectNode n = input(original);
        n.putObject("logo").put("id", "nope");
        save(n).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.logo").value("로고 파일을 다시 올리세요."));
        n.putObject("logo").put("id", pdf);
        save(n).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.logo").value("로고는 이미지 파일만 쓸 수 있습니다."));
        String png = body(mvc.perform(multipart("/api/admin/files").file(new MockMultipartFile("file", "로고.png", "image/png", PNG))
            .with(csrf()).session(admin)).andExpect(status().isCreated()).andReturn()).get("id").asText();
        mvc.perform(get("/files/" + png)).andExpect(status().isNotFound());
        n.putObject("logo").put("id", png);
        JsonNode saved = body(save(n).andExpect(status().isOk()).andReturn());
        assertThat(saved.get("logo").get("name").asText()).isEqualTo("로고.png");
        mvc.perform(get("/api/public/site")).andExpect(jsonPath("$.logoSrc").value("/files/" + png));
        mvc.perform(get("/files/" + png)).andExpect(status().isOk()); // 로고는 방문자에게 열림
    }

    @Test
    void 본문_style_정책은_편집_화면_규칙에_반영() throws Exception {
        ObjectNode n = input(original);
        n.put("contentStyle", "strict");
        save(n).andExpect(status().isOk());
        mvc.perform(get("/api/admin/content-policy").session(admin)).andExpect(jsonPath("$.style").value("strict"));
    }
}
