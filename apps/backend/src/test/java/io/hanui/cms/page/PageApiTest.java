package io.hanui.cms.page;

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
import java.util.UUID;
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

/** 고정 페이지 — 계약 listPages·createPage·getPage·savePage·changePageStatus·previewPage·getPublicPage (개발용 시작 페이지 위에서) */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PageApiTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    private MockHttpSession login(String u, String p) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + u + "\",\"password\":\"" + p + "\"}")).andExpect(status().isOk()).andReturn().getRequest().getSession(false);
    }

    private JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    private JsonNode pageByPath(MockHttpSession s, String path) throws Exception {
        for (JsonNode p : body(mvc.perform(get("/api/admin/pages?status=").session(s)).andReturn())) if (p.get("path").asText().equals(path)) return p;
        for (JsonNode p : body(mvc.perform(get("/api/admin/pages?status=trashed").session(s)).andReturn())) if (p.get("path").asText().equals(path)) return p;
        return null;
    }

    private ResultActions action(MockHttpSession s, long id, String action, int version) throws Exception {
        return mvc.perform(post("/api/admin/pages/" + id + "/" + action).with(csrf()).session(s).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":" + version + "}"));
    }

    private ResultActions save(MockHttpSession s, long id, ObjectNode n) throws Exception {
        return mvc.perform(put("/api/admin/pages/" + id).with(csrf()).session(s).contentType(MediaType.APPLICATION_JSON).content(n.toString()));
    }

    private ObjectNode content(String title, String html, int version) {
        ObjectNode n = json.createObjectNode();
        n.put("title", title).put("bodyHtml", html).put("version", version);
        n.putArray("attachments");
        n.putObject("fields");
        return n;
    }

    private JsonNode create(MockHttpSession s, String path) throws Exception {
        return body(mvc.perform(post("/api/admin/pages").with(csrf()).session(s).contentType(MediaType.APPLICATION_JSON)
            .content("{\"path\":\"" + path + "\",\"title\":\"새 페이지\",\"template\":\"basic\"}")).andExpect(status().isCreated()).andReturn());
    }

    @Test
    void 목록은_만든_순_메뉴_분류가_있고_본문은_없다() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        JsonNode list = body(mvc.perform(get("/api/admin/pages").session(admin)).andExpect(status().isOk()).andReturn());
        assertThat(list.get(0).get("path").asText()).isEqualTo("about/overview");
        assertThat(list.get(0).get("protected").asBoolean()).isTrue();
        assertThat(list.get(0).has("menuGroup")).isTrue();
        // 개발용 시작 메뉴: 기관 소개는 "기관안내" 분류(0번째)
        assertThat(list.get(0).get("menuGroup").get("label").asText()).isEqualTo("기관안내");
        assertThat(list.get(0).get("menuGroup").get("order").asInt()).isZero();
        assertThat(list.get(0).has("bodyHtml")).isFalse();
        JsonNode location = pageByPath(admin, "about/location");
        assertThat(location.get("template").asText()).isEqualTo("location");
        // 공개본의 템플릿 칸 (편집본은 다른 시험이 바꿀 수 있어 공개본으로 본다)
        JsonNode pub = body(mvc.perform(get("/api/public/pages?path=about/location")).andExpect(status().isOk()).andReturn());
        assertThat(pub.get("fields").get("address").asText()).isEqualTo("(00000) 가상시 예시로 123 한울진흥원");
        assertThat(pub.get("fields").get("mapUrl").asText()).isEqualTo("https://map.example.com/place/hanul");
        mvc.perform(get("/api/admin/pages?status=nope").session(admin)).andExpect(status().isBadRequest());
    }

    @Test
    void 추가는_기관_관리자만_주소_검사_중복은_휴지통_포함() throws Exception {
        MockHttpSession editor = login("editor", "editor1234!");
        mvc.perform(post("/api/admin/pages").with(csrf()).session(editor).contentType(MediaType.APPLICATION_JSON)
            .content("{\"path\":\"x\",\"title\":\"x\",\"template\":\"basic\"}")).andExpect(status().isForbidden())
            .andExpect(jsonPath("$.message").value("페이지 추가 권한이 없습니다."));
        MockHttpSession admin = login("admin", "admin1234!");
        String path = "p" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        JsonNode created = body(mvc.perform(post("/api/admin/pages").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"path\":\" /" + path.toUpperCase() + "/ \",\"title\":\" 새 페이지 \",\"template\":\"basic\"}")).andExpect(status().isCreated()).andReturn());
        assertThat(created.get("path").asText()).isEqualTo(path);
        assertThat(created.get("status").asText()).isEqualTo("draft");
        assertThat(created.get("protected").asBoolean()).isFalse();
        mvc.perform(post("/api/admin/pages").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"path\":\"" + path + "\",\"title\":\"중복\",\"template\":\"basic\"}")).andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("duplicate")).andExpect(jsonPath("$.fieldErrors.path").value("이미 있는 주소입니다."));
        action(admin, created.get("id").asLong(), "trash", 1).andExpect(status().isOk());
        mvc.perform(post("/api/admin/pages").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"path\":\"" + path + "\",\"title\":\"중복\",\"template\":\"basic\"}")).andExpect(status().isConflict())
            .andExpect(jsonPath("$.message").value("휴지통에 같은 주소의 페이지가 있습니다. 복원하거나 다른 주소를 쓰세요."));
        mvc.perform(post("/api/admin/pages").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"path\":\"board/x\",\"title\":\"\",\"template\":\"location\"}")).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.path").exists()).andExpect(jsonPath("$.fieldErrors.title").exists())
            .andExpect(jsonPath("$.fieldErrors.template").value("구성을 선택하세요."));
        JsonNode audit = body(mvc.perform(get("/api/admin/audit?category=settings&size=10").session(admin)).andReturn());
        boolean logged = false;
        for (JsonNode e : audit.get("items")) if ("page.create".equals(e.get("action").asText()) && e.get("detail").asText().equals("주소: /" + path)) logged = true;
        assertThat(logged).isTrue();
    }

    @Test
    void 템플릿_칸은_정의된_것만_저장하고_게시할_때_필수를_본다() throws Exception {
        MockHttpSession editor = login("editor", "editor1234!");
        JsonNode location = pageByPath(editor, "about/location");
        long id = location.get("id").asLong();
        ObjectNode n = content("오시는 길", "<h3>교통</h3><p>버스</p>", location.get("version").asInt());
        n.putObject("fields").put("address", "  ").put("phone", "02)12").put("mapUrl", "javascript:alert(1)").put("hack", "x");
        save(editor, id, n).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.phone").value("숫자와 하이픈(-)으로 입력하세요. 예: 000-0000-0000"))
            .andExpect(jsonPath("$.fieldErrors.mapUrl").value("http:// 또는 https://로 시작하는 주소를 입력하세요."));
        n.putObject("fields").put("address", " ").put("phone", "000-1111-2222").put("hack", "x");
        JsonNode saved = body(save(editor, id, n).andExpect(status().isOk()).andReturn());
        assertThat(saved.get("fields").has("hack")).isFalse();
        assertThat(saved.get("fields").has("address")).isFalse(); // 빈 값은 빼고 저장(초안은 필수 칸 없어도 됨)
        assertThat(saved.get("hasUnpublishedChanges").asBoolean()).isTrue();
        action(editor, id, "publish", saved.get("version").asInt()).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.address").value("주소를 입력하세요."));
        // 보호 페이지는 게시 중단·휴지통 불가
        action(editor, id, "unpublish", saved.get("version").asInt()).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("protected-page"));
        action(editor, id, "trash", saved.get("version").asInt()).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("protected-page"));
        save(editor, id, n.put("version", location.get("version").asInt())).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("version-conflict"));
        // 칸 값에 객체를 보내면 그 칸 400, 안에 NUL 키가 있으면 요청 단계에서 400 (독립 검토)
        ObjectNode bad = content("오시는 길", "", saved.get("version").asInt());
        bad.putObject("fields").putObject("address").put("x", 1);
        save(editor, id, bad).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.address").value("글자로 입력하세요."));
        bad.putObject("fields").putObject("address").put("\u0000", 1);
        save(editor, id, bad).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("요청 형식이 올바르지 않습니다."));
        // 칸 순서는 템플릿 정의 순서 (주소·대표전화·지도 링크)
        JsonNode pub = body(mvc.perform(get("/api/public/pages?path=/about/location/")).andExpect(status().isOk()).andReturn()); // 앞뒤 / 허용
        assertThat(pub.get("fields").fieldNames().next()).isEqualTo("address");
    }

    @Test
    void 게시일은_마지막_게시_시각_상태_규칙_공개_미리보기() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        String path = "g" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
        JsonNode created = create(admin, path);
        long id = created.get("id").asLong();
        action(admin, id, "publish", 1).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.body").value("본문을 입력하세요."));
        JsonNode saved = body(save(admin, id, content("공개 시험", "<h2>큰 제목</h2>", 1)).andExpect(status().isOk()).andReturn());
        action(admin, id, "publish", saved.get("version").asInt()).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.issues[0].rule").value("heading-top"));
        saved = body(save(admin, id, content("공개 시험", "<h3>안내</h3><p>내용</p>", saved.get("version").asInt())).andReturn());
        mvc.perform(get("/api/public/pages?path=" + path)).andExpect(status().isNotFound()); // 아직 초안
        JsonNode first = body(action(admin, id, "publish", saved.get("version").asInt()).andExpect(status().isOk()).andReturn());
        mvc.perform(get("/api/public/pages?path=" + path)).andExpect(status().isOk()).andExpect(jsonPath("$.title").value("공개 시험"))
            .andExpect(jsonPath("$.children").isArray());
        Thread.sleep(10);
        JsonNode edited = body(save(admin, id, content("공개 시험 (수정)", "<h3>안내</h3><p>바뀜</p>", first.get("version").asInt())).andReturn());
        mvc.perform(get("/api/public/pages?path=" + path)).andExpect(jsonPath("$.title").value("공개 시험")); // 공개본 그대로
        mvc.perform(get("/api/admin/pages/" + id + "/preview").session(admin)).andExpect(jsonPath("$.title").value("공개 시험 (수정)"));
        JsonNode second = body(action(admin, id, "publish", edited.get("version").asInt()).andExpect(status().isOk()).andReturn());
        assertThat(second.get("publishedAt").asText()).isNotEqualTo(first.get("publishedAt").asText()); // 페이지는 마지막 게시 시각
        JsonNode unpublished = body(action(admin, id, "unpublish", second.get("version").asInt()).andExpect(status().isOk()).andReturn());
        mvc.perform(get("/api/public/pages?path=" + path)).andExpect(status().isNotFound());
        JsonNode trashed = body(action(admin, id, "trash", unpublished.get("version").asInt()).andExpect(status().isOk()).andReturn());
        save(admin, id, content("x", "", trashed.get("version").asInt())).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("invalid-state"));
        JsonNode restored = body(action(admin, id, "restore", trashed.get("version").asInt()).andExpect(status().isOk()).andReturn());
        assertThat(restored.get("status").asText()).isEqualTo("draft");
        mvc.perform(get("/api/public/pages?path=")).andExpect(status().isNotFound());
        mvc.perform(get("/api/public/pages")).andExpect(status().isNotFound());
    }

    @Test
    void 공개_페이지의_하위_목록은_게시_중인_바로_아래만() throws Exception {
        JsonNode business = body(mvc.perform(get("/api/public/pages?path=business")).andExpect(status().isOk()).andReturn());
        assertThat(business.get("template").asText()).isEqualTo("business-index");
        assertThat(business.get("children").toString()).contains("business/startup", "business/education").doesNotContain("business/archive");
        mvc.perform(get("/api/public/pages?path=business/archive")).andExpect(status().isNotFound()); // 초안만 있는 페이지
    }

    @Test
    void 게시_중인_페이지의_첨부는_공개() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        byte[] pdf = "%PDF-1.7\n1 0 obj<<>>endobj\n".getBytes();
        String fileId = body(mvc.perform(multipart("/api/admin/files").file(new MockMultipartFile("file", "규정.pdf", "application/pdf", pdf)).with(csrf()).session(admin))
            .andExpect(status().isCreated()).andReturn()).get("id").asText();
        JsonNode privacy = pageByPath(admin, "policy/privacy");
        long id = privacy.get("id").asLong();
        JsonNode full = body(mvc.perform(get("/api/admin/pages/" + id).session(admin)).andReturn());
        ObjectNode n = content(full.get("title").asText(), full.get("bodyHtml").asText(), full.get("version").asInt());
        n.putArray("attachments").addObject().put("id", fileId);
        JsonNode saved = body(save(admin, id, n).andExpect(status().isOk()).andReturn());
        mvc.perform(get("/files/" + fileId)).andExpect(status().isNotFound());
        action(admin, id, "publish", saved.get("version").asInt()).andExpect(status().isOk());
        mvc.perform(get("/files/" + fileId)).andExpect(status().isOk());
        mvc.perform(get("/api/public/pages?path=policy/privacy")).andExpect(jsonPath("$.attachments[0].name").value("규정.pdf"));
    }
}
