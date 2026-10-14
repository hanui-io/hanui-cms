package io.hanui.cms.post;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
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

/** 게시글 — 계약 상태 규칙 표·공개 목록 규칙·검사 순서·변경 기록 */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class PostApiTest {

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    private MockHttpSession admin;
    private String board;

    private MockHttpSession login(String username, String password) throws Exception {
        MvcResult r = mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + username + "\",\"password\":\"" + password + "\"}")).andExpect(status().isOk()).andReturn();
        return (MockHttpSession) r.getRequest().getSession(false);
    }

    private JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    /** 시험마다 새 게시판 (분류: 일반·채용, 목록 10) */
    @BeforeEach
    void setUp() throws Exception {
        admin = login("admin", "admin1234!");
        board = "p" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        mvc.perform(post("/api/admin/boards").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"key\":\"" + board + "\",\"name\":\"시험 게시판\",\"listSize\":10,\"categories\":[\"일반\",\"채용\"]}")).andExpect(status().isCreated());
    }

    private ObjectNode content(String title, String bodyHtml) {
        ObjectNode n = json.createObjectNode();
        n.put("boardKey", board).put("title", title).put("pinned", false).put("bodyHtml", bodyHtml);
        n.putArray("attachments");
        return n;
    }

    private ResultActions create(MockHttpSession s, ObjectNode n) throws Exception {
        return mvc.perform(post("/api/admin/posts").with(csrf()).session(s).contentType(MediaType.APPLICATION_JSON).content(n.toString()));
    }

    private JsonNode created(String title, String bodyHtml) throws Exception {
        return body(create(admin, content(title, bodyHtml)).andExpect(status().isCreated()).andReturn());
    }

    private ResultActions action(long id, String action, int version) throws Exception {
        return mvc.perform(post("/api/admin/posts/" + id + "/" + action).with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":" + version + "}"));
    }

    private JsonNode publish(JsonNode post) throws Exception {
        return body(action(post.get("id").asLong(), "publish", post.get("version").asInt()).andExpect(status().isOk()).andReturn());
    }

    private ResultActions save(long id, ObjectNode n, int version) throws Exception {
        n.put("version", version);
        return mvc.perform(put("/api/admin/posts/" + id).with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(n.toString()));
    }

    private static final String GOOD = "<h3>안내</h3><p>본문입니다.</p>";

    @Test
    void 작성은_초안_본문은_정리해_저장_입력_오류() throws Exception {
        JsonNode p = created("  공지  ", "<p onclick=\"x()\">글</p><script>alert(1)</script>");
        assertThat(p.get("status").asText()).isEqualTo("draft");
        assertThat(p.get("title").asText()).isEqualTo("공지");
        assertThat(p.get("bodyHtml").asText()).isEqualTo("<p>글</p>");
        assertThat(p.get("version").asInt()).isEqualTo(1);
        assertThat(p.get("updatedBy").asText()).isEqualTo("김관리");
        assertThat(p.get("hasUnpublishedChanges").asBoolean()).isFalse();
        assertThat(p.has("publishedAt")).isFalse();
        assertThat(p.has("category")).isFalse();

        ObjectNode noBoard = content("x", "");
        noBoard.put("boardKey", "nope");
        create(admin, noBoard).andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.boardKey").value("게시판을 선택하세요."));
        ObjectNode bad = content("", "");
        bad.put("category", "없는분류");
        bad.putArray("attachments").addObject().put("id", "no-such-file");
        create(admin, bad).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.title").value("제목을 입력하세요."))
            .andExpect(jsonPath("$.fieldErrors.category").value("분류를 다시 선택하세요."))
            .andExpect(jsonPath("$.fieldErrors.attachments").value("업로드되지 않은 첨부파일이 있습니다. 다시 첨부하세요."));
        ObjectNode longTitle = content("가".repeat(201), "");
        create(admin, longTitle).andExpect(jsonPath("$.fieldErrors.title").value("제목은 200자 이하로 입력하세요."));
        ObjectNode emptyCategory = content("빈 분류", "");
        emptyCategory.put("category", "");
        create(admin, emptyCategory).andExpect(status().isCreated()).andExpect(jsonPath("$.category").doesNotExist());
    }

    @Test
    void 상태_규칙_게시_게시중단_휴지통_복원() throws Exception {
        JsonNode p = created("공지", GOOD);
        long id = p.get("id").asLong();
        JsonNode published = publish(p);
        assertThat(published.get("status").asText()).isEqualTo("published");
        String firstPublishedAt = published.get("publishedAt").asText();

        action(id, "unpublish", published.get("version").asInt() - 1).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("version-conflict"));
        JsonNode unpublished = body(action(id, "unpublish", published.get("version").asInt()).andExpect(status().isOk()).andReturn());
        assertThat(unpublished.get("status").asText()).isEqualTo("unpublished");
        action(id, "unpublish", unpublished.get("version").asInt()).andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("invalid-state"))
            .andExpect(jsonPath("$.message").value("게시 중인 글만 게시 중단할 수 있습니다."));
        action(id, "restore", unpublished.get("version").asInt()).andExpect(jsonPath("$.code").value("invalid-state"));

        Thread.sleep(5);
        JsonNode again = publish(unpublished); // 다시 게시해도 게시일은 처음 그대로
        assertThat(again.get("publishedAt").asText()).isEqualTo(firstPublishedAt);

        JsonNode trashed = body(action(id, "trash", again.get("version").asInt()).andExpect(status().isOk()).andReturn());
        assertThat(trashed.get("status").asText()).isEqualTo("trashed");
        action(id, "trash", trashed.get("version").asInt()).andExpect(jsonPath("$.message").value("이미 휴지통에 있는 글입니다."));
        action(id, "publish", trashed.get("version").asInt()).andExpect(status().isConflict()).andExpect(jsonPath("$.message").value("휴지통의 글은 게시할 수 없습니다."));
        save(id, content("수정", GOOD), trashed.get("version").asInt()).andExpect(status().isConflict())
            .andExpect(jsonPath("$.message").value("휴지통의 글은 복원한 뒤 수정할 수 있습니다."));
        JsonNode restored = body(action(id, "restore", trashed.get("version").asInt()).andExpect(status().isOk()).andReturn());
        assertThat(restored.get("status").asText()).isEqualTo("draft"); // 자동 재게시 없음

        mvc.perform(post("/api/admin/posts/" + id + "/delete").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content("{\"version\":1}"))
            .andExpect(status().isNotFound());
        action(999999, "publish", 1).andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value("게시글을 찾을 수 없습니다."));
        mvc.perform(post("/api/admin/posts/" + id + "/publish").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content("{}"))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.version").exists());
    }

    @Test
    void 게시_전_검사_오류면_거부하고_공개본은_그대로() throws Exception {
        JsonNode empty = created("빈 글", "<p>&nbsp;</p>");
        action(empty.get("id").asLong(), "publish", 1).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("게시하려면 입력 내용을 확인하세요."))
            .andExpect(jsonPath("$.fieldErrors.body").value("본문을 입력하세요."));

        JsonNode p = created("공지", GOOD);
        long id = p.get("id").asLong();
        JsonNode published = publish(p);
        JsonNode saved = body(save(id, content("공지 (수정)", "<h2>큰 제목</h2><img src=\"/files/x\">"), published.get("version").asInt())
            .andExpect(status().isOk()).andReturn());
        assertThat(saved.get("hasUnpublishedChanges").asBoolean()).isTrue();
        JsonNode rejected = body(action(id, "publish", saved.get("version").asInt()).andExpect(status().isBadRequest()).andReturn());
        assertThat(rejected.get("message").asText()).isEqualTo("게시 전 검사에서 고칠 항목이 있습니다.");
        assertThat(rejected.get("fieldErrors").get("body").asText()).startsWith("본문 검사 오류 ");
        List<String> rules = new ArrayList<>();
        rejected.get("issues").forEach(i -> rules.add(i.get("rule").asText()));
        assertThat(rules).contains("heading-top", "image-alt-missing", "image-external");
        assertThat(rejected.get("issues").get(0).has("path")).isTrue();
        // 공개본·상태는 그대로
        mvc.perform(get("/api/public/boards/" + board + "/posts/" + id)).andExpect(status().isOk()).andExpect(jsonPath("$.title").value("공지"));
        mvc.perform(get("/api/admin/posts/" + id).session(admin)).andExpect(jsonPath("$.status").value("published"))
            .andExpect(jsonPath("$.version").value(saved.get("version").asInt()));
        // 공백만 다른 본문은 미게시 변경이 아니다
        JsonNode same = body(save(id, content("공지", "<h3>안내</h3>\n\n   <p>본문입니다.</p>"), saved.get("version").asInt()).andReturn());
        assertThat(same.get("hasUnpublishedChanges").asBoolean()).isFalse();
    }

    @Test
    void 처리할_수_없는_본문은_400_정리_후_길이_제목_공백() throws Exception {
        // 너무 깊게 겹친 본문 — 도우미가 바로 거부, 사용자가 고칠 입력 오류(400)
        create(admin, content("깊은 본문", "<div>".repeat(5000))).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.body").value(org.hamcrest.Matchers.containsString("깊게 겹쳐")));
        // 정리하면 늘어나는 본문(& → &amp;)도 1M자 이하
        create(admin, content("늘어나는 본문", "<p>" + "&".repeat(400_000) + "</p>")).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.body").value(org.hamcrest.Matchers.startsWith("본문은 1MB 이하")));
        // 줄바꿈 없는 공백·BOM만 있는 제목은 빈 제목 (화면 JS trim과 같게)
        create(admin, content("\u00a0\ufeff ", GOOD)).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.title").value("제목을 입력하세요."));
        // 한글 70만 자 본문(약 2MB)은 받는다
        create(admin, content("긴 본문", "<p>" + "가".repeat(700_000) + "</p>")).andExpect(status().isCreated());
    }

    @Test
    void 같은_버전으로_동시에_저장하면_하나만_성공() throws Exception {
        JsonNode p = created("동시", GOOD);
        long id = p.get("id").asLong();
        ExecutorService pool = Executors.newFixedThreadPool(6);
        try {
            List<Callable<Integer>> tasks = new ArrayList<>();
            for (int i = 0; i < 6; i++) {
                int n = i;
                tasks.add(() -> save(id, content("동시 " + n, GOOD), 1).andReturn().getResponse().getStatus());
            }
            List<Integer> codes = new ArrayList<>();
            for (Future<Integer> f : pool.invokeAll(tasks)) codes.add(f.get());
            assertThat(codes.stream().filter(c -> c == 200).count()).isEqualTo(1);
            assertThat(codes.stream().filter(c -> c == 409).count()).isEqualTo(5);
        } finally {
            pool.shutdown();
        }
        mvc.perform(get("/api/admin/posts/" + id).session(admin)).andExpect(jsonPath("$.version").value(2));
    }

    @Test
    void 공개_목록_상단고정_번호_검색_분류_쪽() throws Exception {
        for (int i = 1; i <= 12; i++) {
            ObjectNode n = content("글 " + i, GOOD);
            if (i == 3) n.put("pinned", true);
            if (i % 2 == 0) n.put("category", "채용");
            publish(body(create(admin, n).andExpect(status().isCreated()).andReturn()));
            Thread.sleep(2);
        }
        created("초안은 안 보임", GOOD);
        JsonNode p1 = body(mvc.perform(get("/api/public/boards/" + board + "/posts")).andExpect(status().isOk()).andReturn());
        assertThat(p1.get("size").asInt()).isEqualTo(10); // 게시판 목록 수
        assertThat(p1.get("total").asInt()).isEqualTo(12);
        assertThat(p1.get("totalPages").asInt()).isEqualTo(2);
        assertThat(p1.get("items").size()).isEqualTo(11); // 상단고정 1 + 10
        JsonNode pinned = p1.get("items").get(0);
        assertThat(pinned.get("number").asInt()).isZero();
        assertThat(pinned.get("title").asText()).isEqualTo("글 3");
        assertThat(p1.get("items").get(1).get("title").asText()).isEqualTo("글 12");
        assertThat(p1.get("items").get(1).get("number").asInt()).isEqualTo(12);
        assertThat(p1.get("items").get(1).get("hasAttachment").asBoolean()).isFalse();
        JsonNode p2 = body(mvc.perform(get("/api/public/boards/" + board + "/posts?page=2")).andReturn());
        assertThat(p2.get("items").size()).isEqualTo(2);
        assertThat(p2.get("items").get(1).get("number").asInt()).isEqualTo(1);
        JsonNode beyond = body(mvc.perform(get("/api/public/boards/" + board + "/posts?page=9")).andReturn());
        assertThat(beyond.get("items").size()).isZero();
        assertThat(beyond.get("total").asInt()).isEqualTo(12);

        JsonNode q = body(mvc.perform(get(java.net.URI.create("/api/public/boards/" + board + "/posts?q=" + java.net.URLEncoder.encode("글 1", "UTF-8").replace("+", "%20")))).andReturn());
        assertThat(q.get("total").asInt()).isEqualTo(4); // 글 1, 10, 11, 12 — 상단고정 줄 없음
        assertThat(q.get("items").get(0).get("number").asInt()).isEqualTo(4);
        JsonNode cat = body(mvc.perform(get(java.net.URI.create("/api/public/boards/" + board + "/posts?category=" + java.net.URLEncoder.encode("채용", "UTF-8") + "&size=3"))).andReturn());
        assertThat(cat.get("total").asInt()).isEqualTo(6);
        assertThat(cat.get("items").size()).isEqualTo(3);
        assertThat(cat.get("items").get(0).get("category").asText()).isEqualTo("채용");

        mvc.perform(get("/api/public/boards/" + board + "/posts?q=" + "가".repeat(101))).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.fieldErrors.q").value("검색어는 100자 이하로 입력하세요."));
        mvc.perform(get("/api/public/boards/nope/posts")).andExpect(status().isNotFound());
        // 숫자가 아닌 page·size는 기본값 (mock과 같음)
        mvc.perform(get("/api/public/boards/" + board + "/posts?page=abc&size=0")).andExpect(status().isOk())
            .andExpect(jsonPath("$.page").value(1)).andExpect(jsonPath("$.size").value(10));
        mvc.perform(get("/api/admin/boards/" + board).session(admin)).andExpect(jsonPath("$.postCount").value(13));
    }

    @Test
    void 공개_상세는_게시본만_초안_게시중단은_404() throws Exception {
        JsonNode draft = created("초안", GOOD);
        mvc.perform(get("/api/public/boards/" + board + "/posts/" + draft.get("id").asLong())).andExpect(status().isNotFound());
        JsonNode published = publish(created("게시", GOOD));
        long id = published.get("id").asLong();
        save(id, content("편집 중 제목", "<p>편집 중</p>"), published.get("version").asInt()).andExpect(status().isOk());
        mvc.perform(get("/api/public/boards/" + board + "/posts/" + id)).andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("게시"))
            .andExpect(jsonPath("$.bodyHtml").value(GOOD));
        mvc.perform(get("/api/admin/posts/" + id + "/preview").session(admin)).andExpect(jsonPath("$.title").value("편집 중 제목"))
            .andExpect(jsonPath("$.publishedAt").value(published.get("publishedAt").asText()));
        mvc.perform(get("/api/public/boards/notices/posts/" + id)).andExpect(status().isNotFound()); // 다른 게시판 주소
        JsonNode now = body(mvc.perform(get("/api/admin/posts/" + id).session(admin)).andReturn());
        action(id, "unpublish", now.get("version").asInt()).andExpect(status().isOk());
        mvc.perform(get("/api/public/boards/" + board + "/posts/" + id)).andExpect(status().isNotFound());
    }

    @Test
    void 관리자_목록_최근_글_담당자도_작성과_게시_변경_기록() throws Exception {
        MockHttpSession editor = login("editor", "editor1234!");
        ObjectNode n = content("담당자 글", GOOD);
        JsonNode p = body(create(editor, n).andExpect(status().isCreated()).andReturn());
        assertThat(p.get("updatedBy").asText()).isEqualTo("이담당");
        mvc.perform(post("/api/admin/posts/" + p.get("id").asLong() + "/publish").with(csrf()).session(editor).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":1}")).andExpect(status().isOk());

        JsonNode list = body(mvc.perform(get("/api/admin/posts?board=" + board).session(admin)).andExpect(status().isOk()).andReturn());
        assertThat(list.get("items").get(0).get("title").asText()).isEqualTo("담당자 글");
        assertThat(list.get("items").get(0).has("bodyHtml")).isFalse();
        mvc.perform(get("/api/admin/posts?status=nope").session(admin)).andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/posts?q=" + "가".repeat(101)).session(admin)).andExpect(status().isBadRequest());
        JsonNode recent = body(mvc.perform(get("/api/admin/posts/recent").session(admin)).andReturn());
        assertThat(recent.size()).isLessThanOrEqualTo(5);
        assertThat(recent.get(0).get("boardName").asText()).isEqualTo("시험 게시판");

        JsonNode audit = body(mvc.perform(get("/api/admin/audit?category=content&actor=editor&size=5").session(admin)).andReturn());
        assertThat(audit.get("items").get(0).get("action").asText()).isEqualTo("post.publish");
        assertThat(audit.get("items").get(0).get("target").get("label").asText()).isEqualTo("게시글 #" + p.get("id").asLong() + " \"담당자 글\"");
        assertThat(audit.get("items").get(1).get("action").asText()).isEqualTo("post.create");
    }
}
