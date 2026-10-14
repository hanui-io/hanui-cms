package io.hanui.cms.menu;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/** 메뉴 — 계약 getMenu·saveMenu·getPublicMenu (개발용 시작 메뉴 위에서, 시험마다 원래 메뉴로 되돌린다) */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class MenuApiTest {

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

    private JsonNode menu() throws Exception {
        return body(mvc.perform(get("/api/admin/menu").session(admin)).andExpect(status().isOk()).andReturn());
    }

    private ResultActions save(JsonNode groups, int version) throws Exception {
        ObjectNode n = json.createObjectNode();
        n.set("groups", groups);
        n.put("version", version);
        return mvc.perform(put("/api/admin/menu").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(n.toString()));
    }

    @BeforeEach
    void setUp() throws Exception {
        admin = login("admin", "admin1234!");
        original = menu().get("groups").deepCopy();
    }

    @AfterEach
    void restore() throws Exception {
        save(original, menu().get("version").asInt()).andExpect(status().isOk());
    }

    @Test
    void 시작_메뉴와_대상_상태_담당자는_403() throws Exception {
        JsonNode m = menu();
        assertThat(m.get("groups").size()).isEqualTo(3);
        assertThat(m.get("groups").get(0).get("label").asText()).isEqualTo("기관안내");
        assertThat(m.get("targets").get("board:notices").get("label").asText()).isEqualTo("게시판: 공지사항");
        assertThat(m.get("targets").get("page:about/overview").get("available").asBoolean()).isTrue();
        assertThat(m.get("targets").get("page:business/archive").get("reason").asText()).isEqualTo("페이지가 초안이라 방문자에게 숨겨집니다.");
        MockHttpSession editor = login("editor", "editor1234!");
        mvc.perform(get("/api/admin/menu").session(editor)).andExpect(status().isForbidden()).andExpect(jsonPath("$.message").value("메뉴 설정 권한이 없습니다."));
        mvc.perform(put("/api/admin/menu").with(csrf()).session(editor).contentType(MediaType.APPLICATION_JSON).content("{\"groups\":[],\"version\":1}"))
            .andExpect(status().isForbidden());
    }

    @Test
    void 공개_메뉴는_숨김_게시_중이_아닌_대상_빈_분류를_뺀다() throws Exception {
        JsonNode pub = body(mvc.perform(get("/api/public/menu")).andExpect(status().isOk()).andReturn());
        assertThat(pub.size()).isEqualTo(3);
        assertThat(pub.get(0).get("label").asText()).isEqualTo("기관안내");
        assertThat(pub.get(0).has("path")).isFalse();
        assertThat(pub.get(0).get("children").get(0).get("path").asText()).isEqualTo("/about/overview");
        assertThat(pub.get(2).get("children").get(0).get("path").asText()).isEqualTo("/board/notices");

        ArrayNode groups = (ArrayNode) original.deepCopy();
        ((ObjectNode) groups.get(0).get("items").get(1)).put("visible", false); // 오시는 길 숨김
        ((ObjectNode) groups.get(2)).put("visible", false); // 알림마당 분류 숨김
        ObjectNode archive = json.createObjectNode();
        archive.put("id", "i-archive").put("label", "지난 사업").put("visible", true).putObject("target").put("kind", "page").put("path", "business/archive");
        ObjectNode draftOnly = json.createObjectNode();
        draftOnly.put("id", "g-draft").put("label", "초안만").put("visible", true).putArray("items").add(archive);
        groups.add(draftOnly); // 초안 페이지만 든 분류 → 빈 분류라 빠짐
        save(groups, menu().get("version").asInt()).andExpect(status().isOk());
        pub = body(mvc.perform(get("/api/public/menu")).andReturn());
        assertThat(pub.size()).isEqualTo(2);
        assertThat(pub.get(0).get("children").size()).isEqualTo(1);
        assertThat(pub.toString()).doesNotContain("알림마당", "초안만", "/about/location");
    }

    @Test
    void 저장_검증_버전_충돌_변경_기록() throws Exception {
        int v = menu().get("version").asInt();
        save(original, v - 1).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("version-conflict"));
        ArrayNode eight = json.createArrayNode();
        for (int i = 0; i < 8; i++) eight.add(json.readTree("{\"id\":\"g" + i + "\",\"label\":\"분류" + i + "\",\"visible\":true,\"items\":[]}"));
        save(eight, v).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.groups").value("분류는 7개까지 만들 수 있습니다(주메뉴 한 줄)."));
        ArrayNode bad = (ArrayNode) original.deepCopy();
        ((ObjectNode) bad.get(0)).put("label", " ");
        ObjectNode ghost = json.createObjectNode();
        ghost.put("id", "i-ghost").put("label", "없는 곳").put("visible", true).putObject("target").put("kind", "board").put("key", "nope");
        ((ArrayNode) bad.get(1).get("items")).add(ghost);
        ObjectNode dup = json.createObjectNode();
        dup.put("id", "i-dup").put("label", "중복").put("visible", true).putObject("target").put("kind", "board").put("key", "notices");
        ((ArrayNode) bad.get(1).get("items")).add(dup);
        save(bad, v).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.group-0").value("분류 이름을 입력하세요."))
            .andExpect(jsonPath("$.fieldErrors.item-1-1").value("연결한 게시판·페이지가 없습니다. 항목을 빼세요."));
        mvc.perform(put("/api/admin/menu").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content("{\"groups\":\"x\",\"version\":" + v + "}"))
            .andExpect(status().isBadRequest());
        // 같은 대상 두 번(알림마당의 공지사항 → 사업안내에도)
        ArrayNode twice = (ArrayNode) original.deepCopy();
        ((ArrayNode) twice.get(1).get("items")).add(dup);
        save(twice, v).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.item-2-0").value("같은 게시판·페이지가 메뉴에 이미 있습니다."));

        // version은 숫자 글자도 받는다 (다른 저장 요청과 같음)
        ObjectNode asText = json.createObjectNode();
        asText.set("groups", original);
        asText.put("version", String.valueOf(v));
        JsonNode saved = body(mvc.perform(put("/api/admin/menu").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(asText.toString()))
            .andExpect(status().isOk()).andReturn());
        assertThat(saved.get("version").asInt()).isEqualTo(v + 1);
        assertThat(saved.get("updatedBy").asText()).isEqualTo("김관리");
        JsonNode audit = body(mvc.perform(get("/api/admin/audit?category=settings&size=5").session(admin)).andReturn());
        assertThat(audit.get("items").get(0).get("action").asText()).isEqualTo("menu.save");
        assertThat(audit.get("items").get(0).get("detail").asText()).isEqualTo("분류 3개 · 항목 5개");
    }

    @Test
    void 페이지_목록의_메뉴_분류는_가장_가까운_상위_페이지를_따른다() throws Exception {
        JsonNode pages = body(mvc.perform(get("/api/admin/pages").session(admin)).andReturn());
        for (JsonNode p : pages) {
            if (p.get("path").asText().equals("business/startup")) {
                assertThat(p.get("menuGroup").get("id").asText()).isEqualTo("g-business");
                assertThat(p.get("menuGroup").get("order").asInt()).isEqualTo(1);
            }
            if (p.get("path").asText().equals("policy/privacy")) assertThat(p.get("menuGroup").isNull()).isTrue();
        }
    }
}
