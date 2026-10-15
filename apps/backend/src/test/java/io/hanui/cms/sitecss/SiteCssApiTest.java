package io.hanui.cms.sitecss;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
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

/** 본문 CSS — 계약 getSiteCss·saveSiteCss·restoreSiteCss·getPublicSiteCss (시험마다 끝에 CSS를 비운다) */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class SiteCssApiTest {

    static final byte[] PNG = java.util.HexFormat.of().parseHex("89504e470d0a1a0a0000000d4948445200000001000000010806000000");

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    private MockHttpSession admin;

    private MockHttpSession login(String u, String p) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + u + "\",\"password\":\"" + p + "\"}")).andExpect(status().isOk()).andReturn().getRequest().getSession(false);
    }

    private JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    private JsonNode state() throws Exception {
        return body(mvc.perform(get("/api/admin/site-css").session(admin)).andExpect(status().isOk()).andReturn());
    }

    private ObjectNode input(int version, String... nameCss) {
        ObjectNode n = json.createObjectNode();
        ArrayNode sources = n.putArray("sources");
        for (int i = 0; i < nameCss.length; i += 2) sources.addObject().put("name", nameCss[i]).put("css", nameCss[i + 1]);
        n.put("remBase", 10).put("wrapper", ".contents").put("version", version);
        n.putObject("assets");
        return n;
    }

    private ResultActions save(ObjectNode n) throws Exception {
        return mvc.perform(put("/api/admin/site-css").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(n.toString()));
    }

    private String upload(String name, byte[] data, String type) throws Exception {
        return body(mvc.perform(multipart("/api/admin/files").file(new MockMultipartFile("file", name, type, data)).with(csrf()).session(admin))
            .andExpect(status().isCreated()).andReturn()).get("id").asText();
    }

    @BeforeEach
    void setUp() throws Exception {
        admin = login("admin", "admin1234!");
    }

    @AfterEach
    void clear() throws Exception {
        save(input(state().get("version").asInt())).andExpect(status().isOk());
    }

    @Test
    void 올리면_본문_범위로_바꿔_공개_주소로_내보내고_이미지_짝은_쓰는_이미지만() throws Exception {
        String bg = upload("bg.png", PNG, "image/png");
        String unused = upload("unused.png", PNG, "image/png");
        String pdf = upload("doc.pdf", "%PDF-1.7\n".getBytes(), "application/pdf");
        ObjectNode n = input(state().get("version").asInt(), "site.css",
            ".contents p { font-size: 1.6rem; color: #333 } .contents .box { background: url(images/bg.png) } .contents .doc { background: url(doc.pdf) }"
                + " @import url(https://evil.example/x.css); .contents a { behavior: url(x.htc) }");
        n.putObject("assets").put("bg.png", bg).put("unused.png", unused).put("doc.pdf", pdf);
        JsonNode saved = body(save(n).andExpect(status().isOk()).andReturn());
        assertThat(saved.get("assets").toString()).isEqualTo("{\"bg.png\":\"" + bg + "\"}");
        assertThat(saved.get("sources").get(0).asText()).isEqualTo("site.css");
        assertThat(saved.get("files").get(0).get("css").asText()).contains("1.6rem"); // 원본 그대로 보관
        assertThat(saved.get("rules").asInt()).isGreaterThan(0);
        assertThat(saved.get("removed").size()).isGreaterThan(0);
        assertThat(saved.get("classes").toString()).contains("box");
        int v = saved.get("version").asInt();
        assertThat(saved.get("url").asText()).isEqualTo("/api/public/site-css?v=" + v);

        MvcResult css = mvc.perform(get("/api/public/site-css?v=" + v)).andExpect(status().isOk())
            .andExpect(header().string("Content-Type", org.hamcrest.Matchers.startsWith("text/css")))
            .andExpect(header().string("X-Content-Type-Options", "nosniff"))
            .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("immutable"))).andReturn();
        String text = css.getResponse().getContentAsString();
        assertThat(text).contains(".cms-post-body", "16px", "/files/" + bg).doesNotContain("evil.example", "behavior", "@import");
        mvc.perform(get("/api/public/site-css?v=1")).andExpect(header().string("Cache-Control", "no-cache"));
        mvc.perform(get("/api/public/site")).andExpect(jsonPath("$.siteCssUrl").value("/api/public/site-css?v=" + v));
        mvc.perform(get("/files/" + bg)).andExpect(status().isOk()); // CSS가 쓰는 이미지는 공개
        mvc.perform(get("/files/" + unused)).andExpect(status().isNotFound());
        mvc.perform(get("/files/" + pdf)).andExpect(status().isNotFound());
        JsonNode images = body(mvc.perform(get("/api/admin/site-images").session(admin)).andReturn());
        boolean listed = false;
        for (JsonNode i : images) if (i.get("id").asText().equals(bg) && i.get("usedBy").toString().contains("site-css")) listed = true;
        assertThat(listed).isTrue();
    }

    @Test
    void 확인_오류는_400_안내_버전_충돌은_409_담당자는_403() throws Exception {
        int v = state().get("version").asInt();
        save(input(v - 1, "a.css", "p{}")).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("version-conflict"));
        ObjectNode noList = json.createObjectNode();
        noList.put("version", v).put("remBase", 16);
        save(noList).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("CSS 파일 목록이 없습니다."));
        save(input(v, "a.txt", "p{}")).andExpect(jsonPath("$.message").value(".css 파일 이름(200자 이하, 경로 없이)만 올릴 수 있습니다."));
        save(input(v, "dir/a.css", "p{}")).andExpect(status().isBadRequest());
        save(input(v, "a.css", "p{}", "a.css", "q{}")).andExpect(jsonPath("$.message").value("이름이 같은 CSS 파일이 있습니다. 이름을 바꾸거나 하나만 고르세요."));
        save(input(v, "big.css", "p{color:red}".repeat(90_000))).andExpect(jsonPath("$.message").value("CSS 합계가 1MB를 넘습니다. 본문에 쓰는 CSS만 올리세요."));
        save(input(v, "a.css", "p{}").put("remBase", 40)).andExpect(jsonPath("$.message").value("rem 기준은 8~32px로 넣으세요."));
        save(input(v, "a.css", "p{}").put("textBase", 7)).andExpect(jsonPath("$.message").value("본문 글자 크기는 8~32px로 넣으세요."));
        save(input(v, "a.css", "p{}").put("wrapper", "div .a")).andExpect(jsonPath("$.message").value("본문 감싸개는 .contents나 #content처럼 클래스·id 하나로 넣으세요."));
        ObjectNode many = input(v);
        for (int i = 0; i < 21; i++) ((ArrayNode) many.get("sources")).addObject().put("name", "f" + i + ".css").put("css", "");
        save(many).andExpect(jsonPath("$.message").value("CSS 파일은 한 번에 20개까지 올릴 수 있습니다."));
        // 변환하면 너무 커지는 CSS·아주 깊게 겹친 @media는 안내 문구 400 (독립 검토)
        save(input(v, "huge.css", "a" + ",a".repeat(400_000) + "{color:red}")).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("변환한 CSS가 너무 큽니다(3MB까지). 본문에 쓰는 CSS만 올리세요."));
        save(input(v, "deep.css", "@media screen{".repeat(5000) + "p{color:red}" + "}".repeat(5000))).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("너무 깊게")));
        save(input(v, "a.css", "p{}").put("remBase", "16f")).andExpect(jsonPath("$.message").value("rem 기준은 8~32px로 넣으세요."));
        MockHttpSession editor = login("editor", "editor1234!");
        mvc.perform(get("/api/admin/site-css").session(editor)).andExpect(status().isForbidden()).andExpect(jsonPath("$.message").value("본문 CSS를 바꿀 권한이 없습니다."));
    }

    @Test
    void 되돌리기는_새_버전으로_기록에_없으면_404_비우면_주소가_빠진다() throws Exception {
        JsonNode first = body(save(input(state().get("version").asInt(), "one.css", ".contents p{color:#111}")).andExpect(status().isOk()).andReturn());
        JsonNode second = body(save(input(first.get("version").asInt(), "two.css", ".contents p{color:#222}")).andExpect(status().isOk()).andReturn());
        assertThat(second.get("history").get(0).get("version").asInt()).isEqualTo(first.get("version").asInt());
        assertThat(second.get("history").get(0).get("sources").get(0).asText()).isEqualTo("one.css");
        JsonNode restored = body(mvc.perform(post("/api/admin/site-css/restore").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"target\":" + first.get("version").asInt() + ",\"version\":" + second.get("version").asInt() + "}")).andExpect(status().isOk()).andReturn());
        assertThat(restored.get("version").asInt()).isEqualTo(second.get("version").asInt() + 1);
        assertThat(restored.get("sources").get(0).asText()).isEqualTo("one.css");
        assertThat(mvc.perform(get("/api/public/site-css")).andReturn().getResponse().getContentAsString()).contains("#111");
        mvc.perform(post("/api/admin/site-css/restore").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"target\":99999,\"version\":" + restored.get("version").asInt() + "}")).andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").value("되돌릴 버전을 찾을 수 없습니다."));
        JsonNode audit = body(mvc.perform(get("/api/admin/audit?category=settings&size=3").session(admin)).andReturn());
        assertThat(audit.get("items").get(0).get("action").asText()).isEqualTo("site-css.restore");
        assertThat(audit.get("items").get(0).get("detail").asText()).isEqualTo("v" + first.get("version").asInt() + "의 내용으로");
        assertThat(audit.get("items").get(1).get("detail").asText()).startsWith("파일 two.css · 규칙 ");

        // 공개 CSS 응답에는 보안 토큰 쿠키가 붙지 않는다 (오래 캐시되는 응답)
        MvcResult pubCss = mvc.perform(get("/api/public/site-css?v=" + restored.get("version").asInt())).andReturn();
        assertThat(pubCss.getResponse().getHeaders("Set-Cookie")).noneMatch(h -> h.startsWith("XSRF-TOKEN"));
        assertThat(pubCss.getResponse().getCookie("XSRF-TOKEN")).isNull(); // MockMvc는 쿠키를 헤더가 아니라 여기에 둔다
        assertThat(mvc.perform(get("/api/public/site")).andReturn().getResponse().getCookie("XSRF-TOKEN")).isNull();
        // 기록은 10개까지만 남는다
        int ver = restored.get("version").asInt();
        for (int i = 0; i < 11; i++) ver = body(save(input(ver, "n" + i + ".css", "p{}")).andExpect(status().isOk()).andReturn()).get("version").asInt();
        JsonNode many = state();
        assertThat(many.get("history").size()).isEqualTo(10);
        mvc.perform(post("/api/admin/site-css/restore").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"target\":" + first.get("version").asInt() + ",\"version\":" + ver + "}")).andExpect(status().isNotFound());
        restored = many;
        JsonNode cleared = body(save(input(restored.get("version").asInt())).andExpect(status().isOk()).andReturn());
        assertThat(cleared.has("url")).isFalse();
        assertThat(mvc.perform(get("/api/public/site-css")).andReturn().getResponse().getContentAsString()).isEmpty();
        mvc.perform(get("/api/public/site")).andExpect(jsonPath("$.siteCssUrl").doesNotExist());
    }
}
