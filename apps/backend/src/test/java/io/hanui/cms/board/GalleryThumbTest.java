package io.hanui.cms.board;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.UUID;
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

/**
 * 갤러리 목록 썸네일 (계약 PublicPostSummary.thumbUrl)
 *
 * 썸네일은 첨부 "첫 장"이 아니라 "첫 이미지"다 — 행사 글은 계획서 pdf를 먼저 붙이고 사진을 뒤에 붙인다.
 * PostMapper의 `thumb` 조각(jsonb_array_elements_text … WITH ORDINALITY)이 첨부 순서를 지키는지,
 * 이미지가 없으면 칸을 아예 빼는지(NON_ABSENT)를 실제 DB로 확인한다.
 */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class GalleryThumbTest {

    /** 1×1 PNG·2×2 PNG·PDF 머리 바이트 (FileApiTest와 같은 값) */
    private static final byte[] PNG = hex("89504e470d0a1a0a0000000d4948445200000001000000010806000000");
    private static final byte[] PNG2 = hex("89504e470d0a1a0a0000000d4948445200000002000000020806000000");
    private static final byte[] PDF = "%PDF-1.7\n%âãÏÓ\n1 0 obj<<>>endobj\n".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1);

    private static byte[] hex(String s) {
        byte[] out = new byte[s.length() / 2];
        for (int i = 0; i < out.length; i++) out[i] = (byte) Integer.parseInt(s.substring(i * 2, i * 2 + 2), 16);
        return out;
    }

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    private MockHttpSession admin;
    private String board;

    private JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    @BeforeEach
    void setUp() throws Exception {
        MvcResult login = mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"admin\",\"password\":\"admin1234!\"}")).andExpect(status().isOk()).andReturn();
        admin = (MockHttpSession) login.getRequest().getSession(false);
        board = "g" + UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        mvc.perform(post("/api/admin/boards").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"key\":\"" + board + "\",\"name\":\"사진 게시판\",\"listSize\":10,\"listType\":\"gallery\",\"categories\":[]}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.listType").value("gallery"));
    }

    /** 첨부 하나 올리고 계약 Attachment를 돌려받는다 */
    private JsonNode upload(String name, String mimeType, byte[] data) throws Exception {
        return body(mvc.perform(multipart("/api/admin/files").file(new MockMultipartFile("file", name, mimeType, data))
            .with(csrf()).session(admin)).andExpect(status().isCreated()).andReturn());
    }

    /** 글을 만들고 바로 게시한다. attachments는 넘긴 순서를 지킨다 */
    private long publishedPost(String title, JsonNode... attachments) throws Exception {
        ObjectNode n = json.createObjectNode();
        n.put("boardKey", board).put("title", title).put("pinned", false).put("bodyHtml", "<p>본문</p>");
        ArrayNode arr = n.putArray("attachments");
        for (JsonNode a : attachments) arr.add(a);
        JsonNode created = body(mvc.perform(post("/api/admin/posts").with(csrf()).session(admin)
            .contentType(MediaType.APPLICATION_JSON).content(n.toString())).andExpect(status().isCreated()).andReturn());
        long id = created.get("id").asLong();
        mvc.perform(post("/api/admin/posts/" + id + "/publish").with(csrf()).session(admin)
                .contentType(MediaType.APPLICATION_JSON).content("{\"version\":" + created.get("version").asInt() + "}"))
            .andExpect(status().isOk());
        return id;
    }

    private JsonNode publicRow(long id) throws Exception {
        JsonNode page = body(mvc.perform(get("/api/public/boards/" + board + "/posts")).andExpect(status().isOk()).andReturn());
        for (JsonNode item : page.get("items")) if (item.get("id").asLong() == id) return item;
        throw new AssertionError("공개 목록에 글 " + id + "이 없습니다");
    }

    @Test
    void 썸네일은_첨부_첫_이미지다_첫_장이_아니다() throws Exception {
        // pdf를 먼저, 이미지를 뒤에 붙인다 — 행사 글의 흔한 순서
        JsonNode plan = upload("행사계획.pdf", "application/pdf", PDF);
        JsonNode photo = upload("사진.png", "image/png", PNG);
        long id = publishedPost("가을 문화한마당", plan, photo);

        JsonNode row = publicRow(id);
        assertThat(row.get("thumbUrl").asText()).isEqualTo("/files/" + photo.get("id").asText());
        assertThat(row.get("hasAttachment").asBoolean()).isTrue();
    }

    @Test
    void 이미지가_여러_장이면_첨부_순서상_첫_이미지를_쓴다() throws Exception {
        JsonNode first = upload("첫사진.png", "image/png", PNG);
        JsonNode second = upload("둘째사진.png", "image/png", PNG2);
        long id = publishedPost("개관식", first, second);

        assertThat(publicRow(id).get("thumbUrl").asText()).isEqualTo("/files/" + first.get("id").asText());
    }

    @Test
    void 이미지_첨부가_없으면_칸을_보내지_않는다() throws Exception {
        // 계약: null이 아니라 생략 (응답 record가 @JsonInclude(NON_ABSENT))
        long onlyDoc = publishedPost("제설 대비 훈련", upload("계획.pdf", "application/pdf", PDF));
        JsonNode docRow = publicRow(onlyDoc);
        assertThat(docRow.has("thumbUrl")).isFalse();
        assertThat(docRow.get("hasAttachment").asBoolean()).isTrue();

        long noAttachment = publishedPost("첨부 없는 글");
        JsonNode bareRow = publicRow(noAttachment);
        assertThat(bareRow.has("thumbUrl")).isFalse();
        assertThat(bareRow.get("hasAttachment").asBoolean()).isFalse();
    }

    @Test
    void 일반_목록_게시판도_같은_값을_준다_화면만_안_쓴다() throws Exception {
        // thumbUrl은 목록 형태와 무관하게 공개 목록 질의에 붙는다 — 쓸지 말지는 화면이 정한다
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/admin/boards/" + board)
                .with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"사진 게시판\",\"listSize\":10,\"listType\":\"list\",\"categories\":[]}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.listType").value("list"));

        JsonNode photo = upload("사진.png", "image/png", PNG);
        long id = publishedPost("목록형 글", photo);
        assertThat(publicRow(id).get("thumbUrl").asText()).isEqualTo("/files/" + photo.get("id").asText());
    }

    @Test
    void 상단고정_글은_맨_위와_원래_자리에_같은_썸네일로_나온다() throws Exception {
        JsonNode photo = upload("공지사진.png", "image/png", PNG);
        ObjectNode n = json.createObjectNode();
        n.put("boardKey", board).put("title", "상단고정 공지").put("pinned", true).put("bodyHtml", "<p>본문</p>");
        n.putArray("attachments").add(photo);
        JsonNode created = body(mvc.perform(post("/api/admin/posts").with(csrf()).session(admin)
            .contentType(MediaType.APPLICATION_JSON).content(n.toString())).andExpect(status().isCreated()).andReturn());
        long pinnedId = created.get("id").asLong();
        mvc.perform(post("/api/admin/posts/" + pinnedId + "/publish").with(csrf()).session(admin)
            .contentType(MediaType.APPLICATION_JSON).content("{\"version\":" + created.get("version").asInt() + "}")).andExpect(status().isOk());

        JsonNode page = body(mvc.perform(get("/api/public/boards/" + board + "/posts")).andExpect(status().isOk()).andReturn());
        java.util.List<JsonNode> rows = new java.util.ArrayList<>();
        page.get("items").forEach(i -> { if (i.get("id").asLong() == pinnedId) rows.add(i); });
        // 상단고정 글은 두 줄로 나온다 (맨 위는 number 0) — 두 줄 모두 같은 썸네일이어야 한다
        assertThat(rows).hasSize(2);
        assertThat(rows.get(0).get("number").asInt()).isZero();
        for (JsonNode row : rows) {
            assertThat(row.get("thumbUrl").asText()).isEqualTo("/files/" + photo.get("id").asText());
        }
    }
}
