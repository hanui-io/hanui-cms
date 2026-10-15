package io.hanui.cms.file;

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
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.ByteArrayOutputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/** 파일 — 계약 uploadFile·getFiles·replaceFile·listSiteImages·내려받기(공개 판정) */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class FileApiTest {

    static final byte[] PNG = hex("89504e470d0a1a0a0000000d4948445200000001000000010806000000");
    static final byte[] PNG2 = hex("89504e470d0a1a0a0000000d4948445200000002000000020806000000");
    static final byte[] PDF = "%PDF-1.7\n%âãÏÓ\n1 0 obj<<>>endobj\n".getBytes(java.nio.charset.StandardCharsets.ISO_8859_1);

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    static byte[] hex(String h) {
        return java.util.HexFormat.of().parseHex(h);
    }

    static byte[] zip(String... entries) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream z = new ZipOutputStream(out)) {
            for (String e : entries) {
                z.putNextEntry(new ZipEntry(e));
                z.write("<x/>".getBytes());
                z.closeEntry();
            }
        }
        return out.toByteArray();
    }

    private MockHttpSession login(String u, String p) throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + u + "\",\"password\":\"" + p + "\"}")).andExpect(status().isOk()).andReturn().getRequest().getSession(false);
    }

    private ResultActions upload(MockHttpSession s, String name, byte[] data) throws Exception {
        return mvc.perform(multipart("/api/admin/files").file(new MockMultipartFile("file", name, "application/octet-stream", data)).with(csrf()).session(s));
    }

    private JsonNode uploaded(MockHttpSession s, String name, byte[] data) throws Exception {
        return json.readTree(upload(s, name, data).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
    }

    private JsonNode body(MvcResult r) throws Exception {
        return json.readTree(r.getResponse().getContentAsString());
    }

    @Test
    void 올리기는_형식_내용_구성을_확인한다() throws Exception {
        MockHttpSession editor = login("editor", "editor1234!");
        JsonNode png = uploaded(editor, "폴더/하위/로고.png", PNG);
        assertThat(png.get("id").asText()).startsWith("up-");
        assertThat(png.get("name").asText()).isEqualTo("로고.png");
        assertThat(png.get("mimeType").asText()).isEqualTo("image/png");
        assertThat(png.get("url").asText()).isEqualTo("/files/" + png.get("id").asText());
        assertThat(png.get("size").asLong()).isEqualTo(PNG.length);
        uploaded(editor, "보고서.docx", zip("[Content_Types].xml", "word/document.xml"));
        uploaded(editor, "통계.xlsx", zip("[Content_Types].xml", "xl/workbook.xml"));
        uploaded(editor, "공문.hwpx", zip("mimetype", "Contents/content.hpf"));

        upload(editor, "virus.exe", PNG).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("등록할 수 없는 파일 형식입니다.")));
        upload(editor, "문서.pdf", hex("4d5a90000300000004000000")).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("파일 내용이 PDF 형식이 아닙니다. 확장자만 바꾼 파일은 올릴 수 없습니다."));
        upload(editor, "가짜.docx", zip("hello.txt")).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("파일 내용이 DOCX 문서가 아닙니다. 확장자만 바꾼 파일은 올릴 수 없습니다."));
        upload(editor, "빈.pdf", new byte[0]).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("빈 파일은 등록할 수 없습니다."));
        upload(editor, "a.svg", "<svg onload=alert(1)>".getBytes()).andExpect(status().isBadRequest());
        mvc.perform(multipart("/api/admin/files").with(csrf()).session(editor)).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("파일을 선택하세요."));
        mvc.perform(multipart("/api/admin/files").file(new MockMultipartFile("file", "a.png", "image/png", PNG))).andExpect(status().isForbidden()); // CSRF·로그인

        // 정보 조회: 없는 id는 빠진다
        JsonNode info = body(mvc.perform(get("/api/admin/files?ids=" + png.get("id").asText() + ",nope,../x").session(editor)).andExpect(status().isOk()).andReturn());
        assertThat(info.size()).isEqualTo(1);
        assertThat(info.get(0).get("name").asText()).isEqualTo("로고.png");
    }

    @Test
    void 내려받기는_게시_중인_글이_쓰는_파일만_공개() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        JsonNode pdf = uploaded(admin, "안내문.pdf", PDF);
        JsonNode img = uploaded(admin, "사진.png", PNG);
        String pdfUrl = "/files/" + pdf.get("id").asText();
        String imgUrl = "/files/" + img.get("id").asText();

        ObjectNode post = json.createObjectNode();
        post.put("boardKey", "notices").put("title", "첨부 글").put("pinned", false)
            // 우리 파일의 전체 주소는 저장할 때 상대 주소로 바뀐다
            .put("bodyHtml", "<h3>안내</h3><p><img src=\"https://old.example.go.kr" + imgUrl + "\" alt=\"센터 전경\"></p>");
        post.putArray("attachments").addObject().put("id", pdf.get("id").asText());
        JsonNode created = body(mvc.perform(post("/api/admin/posts").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(post.toString()))
            .andExpect(status().isCreated()).andReturn());
        assertThat(created.get("bodyHtml").asText()).contains("src=\"" + imgUrl + "\"");
        assertThat(created.get("attachments").get(0).get("name").asText()).isEqualTo("안내문.pdf");

        // 초안: 방문자 404, 관리자는 볼 수 있음(캐시 안 함)
        mvc.perform(get(pdfUrl)).andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value("파일을 찾을 수 없습니다."));
        mvc.perform(get(pdfUrl).session(admin)).andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("no-store")));

        long id = created.get("id").asLong();
        JsonNode published = body(mvc.perform(post("/api/admin/posts/" + id + "/publish").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":1}")).andExpect(status().isOk()).andReturn()); // 본문 이미지는 우리 파일 — 외부 이미지 오류 아님

        MvcResult file = mvc.perform(get(pdfUrl)).andExpect(status().isOk())
            .andExpect(header().string("Content-Type", "application/pdf"))
            .andExpect(header().string("X-Content-Type-Options", "nosniff"))
            .andExpect(header().string("Cache-Control", org.hamcrest.Matchers.containsString("max-age=60")))
            .andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("attachment;"))).andReturn();
        assertThat(file.getResponse().getContentAsByteArray()).isEqualTo(PDF);
        assertThat(file.getResponse().getHeader("Content-Disposition")).contains("filename*=UTF-8''%EC%95%88%EB%82%B4%EB%AC%B8.pdf");
        mvc.perform(get(imgUrl)).andExpect(status().isOk()).andExpect(header().string("Content-Disposition", org.hamcrest.Matchers.startsWith("inline;")));
        // 일부만 받기(Range)
        mvc.perform(get(pdfUrl).header("Range", "bytes=0-3")).andExpect(status().isPartialContent());
        mvc.perform(get("/api/public/boards/notices/posts")).andExpect(jsonPath("$.items[0].hasAttachment").value(true));

        // 휴지통으로 옮기면 다시 비공개
        mvc.perform(post("/api/admin/posts/" + id + "/trash").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":" + published.get("version").asInt() + "}")).andExpect(status().isOk());
        mvc.perform(get(pdfUrl)).andExpect(status().isNotFound());
        mvc.perform(get(imgUrl)).andExpect(status().isNotFound());
        mvc.perform(get("/files/nope")).andExpect(status().isNotFound());
        mvc.perform(get("/files/..%2f..%2fetc%2fpasswd")).andExpect(status().is4xxClientError());
    }

    @Test
    void 다른_도메인_주소로는_비공개_파일을_공개시키지_못한다() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        JsonNode secret = uploaded(admin, "비공개.pdf", PDF);
        ObjectNode post = json.createObjectNode();
        // 본문 글자에만 있거나 다른 도메인 주소(없는 파일로 보고 그대로 둠)는 공개 근거가 아니다 — 실제 img src·a href의 상대 주소만
        post.put("boardKey", "notices").put("title", "글자만").put("pinned", false)
            .put("bodyHtml", "<h3>안내</h3><p>/files/" + secret.get("id").asText() + " 를 보세요</p>");
        post.putArray("attachments");
        JsonNode created = body(mvc.perform(post("/api/admin/posts").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(post.toString()))
            .andExpect(status().isCreated()).andReturn());
        mvc.perform(post("/api/admin/posts/" + created.get("id").asLong() + "/publish").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"version\":1}")).andExpect(status().isOk());
        mvc.perform(get("/files/" + secret.get("id").asText())).andExpect(status().isNotFound());
    }

    @Test
    void 이미지_바꾸기는_기관_관리자만_이미지끼리_사이트_이미지_목록() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        JsonNode img = uploaded(admin, "배너.gif", hex("474946383961010001000000000000000000"));
        JsonNode pdf = uploaded(admin, "문서.pdf", PDF);
        String id = img.get("id").asText();

        ObjectNode post = json.createObjectNode();
        post.put("boardKey", "notices").put("title", "배너 글").put("pinned", false).put("bodyHtml", "<p><img src=\"/files/" + id + "\" alt=\"배너\"></p>");
        post.putArray("attachments");
        JsonNode created = body(mvc.perform(post("/api/admin/posts").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(post.toString()))
            .andExpect(status().isCreated()).andReturn());
        JsonNode images = body(mvc.perform(get("/api/admin/site-images").session(admin)).andExpect(status().isOk()).andReturn());
        JsonNode mine = null;
        for (JsonNode i : images) if (i.get("id").asText().equals(id)) mine = i;
        assertThat(mine).isNotNull();
        assertThat(mine.get("usedBy").get(0).get("kind").asText()).isEqualTo("post");
        assertThat(mine.get("usedBy").get(0).get("id").asLong()).isEqualTo(created.get("id").asLong());
        assertThat(mine.get("usedBy").get(0).get("label").asText()).isEqualTo("배너 글");

        MockHttpSession editor = login("editor", "editor1234!");
        // 조회는 담당자도 된다(글의 외부 이미지 가져오기가 씀), 바꾸기는 기관 관리자만
        mvc.perform(get("/api/admin/site-images").session(editor)).andExpect(status().isOk());
        mvc.perform(multipart(HttpMethod.PUT, "/api/admin/files/" + id).file(new MockMultipartFile("file", "새배너.png", "image/png", PNG2)).with(csrf()).session(editor))
            .andExpect(status().isForbidden()).andExpect(jsonPath("$.message").value("이미지를 바꿀 권한이 없습니다."));

        JsonNode replaced = body(mvc.perform(multipart(HttpMethod.PUT, "/api/admin/files/" + id).file(new MockMultipartFile("file", "새배너.png", "image/png", PNG2))
            .with(csrf()).session(admin)).andExpect(status().isOk()).andReturn());
        assertThat(replaced.get("id").asText()).isEqualTo(id); // 주소 그대로
        assertThat(replaced.get("name").asText()).isEqualTo("새배너.png");
        assertThat(replaced.get("mimeType").asText()).isEqualTo("image/png");
        assertThat(mvc.perform(get("/files/" + id).session(admin)).andReturn().getResponse().getContentAsByteArray()).isEqualTo(PNG2);

        mvc.perform(multipart(HttpMethod.PUT, "/api/admin/files/" + pdf.get("id").asText()).file(new MockMultipartFile("file", "a.png", "image/png", PNG))
            .with(csrf()).session(admin)).andExpect(status().isNotFound());
        mvc.perform(multipart(HttpMethod.PUT, "/api/admin/files/" + id).file(new MockMultipartFile("file", "a.pdf", "application/pdf", PDF))
            .with(csrf()).session(admin)).andExpect(status().isBadRequest());

        JsonNode audit = body(mvc.perform(get("/api/admin/audit?category=content&size=10").session(admin)).andReturn());
        boolean replacedLogged = false;
        for (JsonNode e : audit.get("items")) if ("file.replace".equals(e.get("action").asText()) && id.equals(e.get("target").get("id").asText())) replacedLogged = true;
        assertThat(replacedLogged).isTrue();
    }

    @Test
    void 첨부는_10개까지_올린_파일만() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        ObjectNode post = json.createObjectNode();
        post.put("boardKey", "notices").put("title", "첨부 많음").put("pinned", false).put("bodyHtml", "<p>a</p>");
        var list = post.putArray("attachments");
        String one = uploaded(admin, "a.pdf", PDF).get("id").asText();
        for (int i = 0; i < 11; i++) list.addObject().put("id", one);
        mvc.perform(post("/api/admin/posts").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(post.toString()))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.attachments").value("첨부파일은 10개까지 등록할 수 있습니다."));
    }

    @Test
    void 긴_확장자_이름은_400_본문_파일_참조는_500개까지() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        upload(admin, "a." + "x".repeat(300), PNG).andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("등록할 수 없는 파일 형식입니다.")));
        StringBuilder body = new StringBuilder("<p>");
        for (int i = 0; i < 501; i++) body.append("<a href=\"/files/r").append(i).append("\">").append(i).append("</a>");
        ObjectNode post = json.createObjectNode();
        post.put("boardKey", "notices").put("title", "참조 많음").put("pinned", false).put("bodyHtml", body.append("</p>").toString());
        post.putArray("attachments");
        mvc.perform(post("/api/admin/posts").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON).content(post.toString()))
            .andExpect(status().isBadRequest()).andExpect(jsonPath("$.fieldErrors.body").value("본문에 넣은 파일(이미지·링크)은 500개까지입니다."));
    }

    @Test
    void 임시_비밀번호_상태에서는_비공개_파일도_못_받는다() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        String secret = uploaded(admin, "비공개.pdf", PDF).get("id").asText();
        String username = "t" + java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 10);
        JsonNode created = body(mvc.perform(post("/api/admin/users").with(csrf()).session(admin).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"" + username + "\",\"name\":\"임시\",\"role\":\"editor\"}")).andExpect(status().isCreated()).andReturn());
        MockHttpSession temp = login(username, created.get("temporaryPassword").asText());
        mvc.perform(get("/files/" + secret).session(temp)).andExpect(status().isNotFound());
        mvc.perform(get("/files/" + secret).session(admin)).andExpect(status().isOk());
    }

    @Test
    void 이미지_바꾸기_대상이_없으면_404() throws Exception {
        MockHttpSession admin = login("admin", "admin1234!");
        mvc.perform(multipart(HttpMethod.PUT, "/api/admin/files/nope").file(new MockMultipartFile("file", "a.png", "image/png", PNG)).with(csrf()).session(admin))
            .andExpect(status().isNotFound()).andExpect(jsonPath("$.message").value("바꿀 이미지를 찾을 수 없습니다."));
        mvc.perform(put("/api/admin/files/nope").with(csrf()).session(admin)).andExpect(status().is4xxClientError());
    }
}
