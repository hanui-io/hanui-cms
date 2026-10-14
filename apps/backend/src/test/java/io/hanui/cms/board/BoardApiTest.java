package io.hanui.cms.board;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

/** 게시판 — 계약 listBoards·getBoard·createBoard·updateBoard·listPublicBoards */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class BoardApiTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    private MockHttpSession login(String username, String password) throws Exception {
        MvcResult r = mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}")).andExpect(status().isOk()).andReturn();
        return (MockHttpSession) r.getRequest().getSession(false);
    }

    private JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    private static String key() {
        return "b" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    }

    @Test
    void 개발용_예시_게시판과_공개_목록() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        JsonNode list = body(mvc.perform(get("/api/admin/boards").session(admin)).andExpect(status().isOk()).andReturn());
        assertThat(list.get(0).get("key").asText()).isEqualTo("notices"); // 만든 순
        assertThat(list.get(0).get("categories").toString()).isEqualTo("[\"일반\",\"채용\",\"입찰\"]");
        assertThat(list.get(0).get("postCount").asInt()).isZero();
        mvc.perform(get("/api/public/boards")).andExpect(status().isOk())
            .andExpect(jsonPath("$[0].key").value("notices"))
            .andExpect(jsonPath("$[0].postCount").doesNotExist())
            .andExpect(jsonPath("$[0].createdAt").doesNotExist());
    }

    @Test
    void 추가_조회_수정과_변경_기록() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        String key = key();
        JsonNode created = body(mvc.perform(post("/api/admin/boards").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"key\":\"  " + key + " \",\"name\":\" 보도자료 \",\"listSize\":10,\"categories\":[\" 보도 \",\"\",\"해명\"]}"))
            .andExpect(status().isCreated()).andReturn());
        assertThat(created.get("key").asText()).isEqualTo(key);
        assertThat(created.get("name").asText()).isEqualTo("보도자료");
        assertThat(created.get("categories").toString()).isEqualTo("[\"보도\",\"해명\"]");
        assertThat(created.get("createdAt").asText()).isNotBlank();

        mvc.perform(get("/api/admin/boards/" + key).session(admin)).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("보도자료"));
        mvc.perform(put("/api/admin/boards/" + key).with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"key\":\"other\",\"name\":\"보도자료실\",\"listSize\":15,\"categories\":[\"보도\"]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.key").value(key)) // 주소는 바뀌지 않는다
            .andExpect(jsonPath("$.listSize").value(15));

        JsonNode audit = body(mvc.perform(get("/api/admin/audit?category=settings&size=100").session(admin)).andReturn());
        List<JsonNode> mine = new ArrayList<>();
        audit.get("items").forEach(e -> { if (e.has("target") && e.get("target").get("id").asText().equals(key)) mine.add(e); });
        assertThat(mine).hasSize(2);
        assertThat(mine.get(0).get("action").asText()).isEqualTo("board.update");
        assertThat(mine.get(0).get("detail").asText()).isEqualTo("이름: 보도자료 → 보도자료실, 목록 수: 10 → 15, 분류: 보도·해명 → 보도");
        assertThat(mine.get(0).get("target").get("label").asText()).isEqualTo("보도자료실 (/board/" + key + ")");
        assertThat(mine.get(1).get("action").asText()).isEqualTo("board.create");
    }

    @Test
    void 입력_오류_중복_없는_게시판() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        mvc.perform(post("/api/admin/boards").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"key\":\"Press\",\"name\":\"\",\"listSize\":25,\"categories\":[\"a\",\"a\"]}"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.key").exists())
            .andExpect(jsonPath("$.fieldErrors.name").value("게시판 이름을 입력하세요."))
            .andExpect(jsonPath("$.fieldErrors.listSize").value("목록 수를 선택하세요."))
            .andExpect(jsonPath("$.fieldErrors.categories").value("같은 분류가 중복되었습니다."));
        mvc.perform(post("/api/admin/boards").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"key\":\"notices\",\"name\":\"중복\",\"listSize\":10,\"categories\":[]}"))
            .andExpect(status().isConflict())
            .andExpect(jsonPath("$.code").value("duplicate"))
            .andExpect(jsonPath("$.fieldErrors.key").value("이미 사용 중인 게시판 주소입니다."));
        mvc.perform(get("/api/admin/boards/zzzz").session(admin)).andExpect(status().isNotFound())
            .andExpect(jsonPath("$.message").value("게시판을 찾을 수 없습니다."));
        mvc.perform(get("/api/admin/boards/NOPE").session(admin)).andExpect(status().isNotFound());
        mvc.perform(put("/api/admin/boards/zzzz").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"x\",\"listSize\":10,\"categories\":[]}"))
            .andExpect(status().isNotFound());
    }

    @Test
    void 같은_주소를_동시에_만들면_하나만_201() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        String key = key();
        ExecutorService pool = Executors.newFixedThreadPool(8);
        try {
            List<Callable<Integer>> tasks = new ArrayList<>();
            for (int i = 0; i < 8; i++) {
                tasks.add(() -> mvc.perform(post("/api/admin/boards").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                    .content("{\"key\":\"" + key + "\",\"name\":\"동시\",\"listSize\":10,\"categories\":[]}")).andReturn().getResponse().getStatus());
            }
            List<Integer> codes = new ArrayList<>();
            for (Future<Integer> f : pool.invokeAll(tasks)) codes.add(f.get());
            assertThat(codes.stream().filter(c -> c == 201).count()).isEqualTo(1);
            assertThat(codes.stream().filter(c -> c == 409).count()).isEqualTo(7);
        } finally {
            pool.shutdown();
        }
    }

    @Test
    void 콘텐츠_담당자는_조회만_추가_수정은_403과_거부_기록() throws Exception {
        MockHttpSession editor = login("editor", "editor1234!");
        mvc.perform(get("/api/admin/boards").session(editor)).andExpect(status().isOk());
        mvc.perform(get("/api/admin/boards/notices").session(editor)).andExpect(status().isOk());
        mvc.perform(post("/api/admin/boards").with(csrf()).session(editor).contentType(MediaType.APPLICATION_JSON)
                .content("{\"key\":\"" + key() + "\",\"name\":\"x\",\"listSize\":10,\"categories\":[]}"))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.message").value("게시판 설정 권한이 없습니다."));
        mvc.perform(put("/api/admin/boards/notices").with(csrf()).session(editor).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"x\",\"listSize\":10,\"categories\":[]}"))
            .andExpect(status().isForbidden());
        MockHttpSession admin = login("admin", "admin1234!");
        JsonNode denied = body(mvc.perform(get("/api/admin/audit?category=denied&actor=editor&size=2").session(admin)).andReturn());
        assertThat(denied.get("items").get(0).get("target").get("label").asText()).isEqualTo("PUT /api/admin/boards/notices");
        assertThat(denied.get("items").get(1).get("target").get("label").asText()).isEqualTo("POST /api/admin/boards");
        assertThat(denied.get("total").asInt()).isGreaterThanOrEqualTo(2);
        // 이름이 바뀌지 않았다
        mvc.perform(get("/api/admin/boards/notices").session(admin)).andExpect(jsonPath("$.name").value("공지사항"));
    }
}
