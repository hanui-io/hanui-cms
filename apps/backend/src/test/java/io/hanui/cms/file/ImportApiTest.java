package io.hanui.cms.file;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** 외부 이미지 가져오기 — 로컬 시험 서버(127.0.0.1)로: 성공·이름·리다이렉트 재검사·형식·크기·원본 오류 (hanui.import.allow-local=true는 시험 전용) */
@SpringBootTest(properties = "hanui.import.allow-local=true")
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ImportApiTest {

    static HttpServer server;
    static String base;

    @Autowired
    private MockMvc mvc;

    @Autowired
    private ObjectMapper json;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeAll
    static void startServer() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/img/", ex -> { // 확장자 없는 주소 → 응답 형식으로 .png
            ex.getResponseHeaders().add("Content-Type", "image/png");
            ex.sendResponseHeaders(200, FileApiTest.PNG.length);
            try (OutputStream o = ex.getResponseBody()) { o.write(FileApiTest.PNG); }
        });
        server.createContext("/fake.png", ex -> {
            byte[] html = "<html>not image</html>".getBytes();
            ex.sendResponseHeaders(200, html.length);
            try (OutputStream o = ex.getResponseBody()) { o.write(html); }
        });
        server.createContext("/huge.png", ex -> {
            ex.getResponseHeaders().add("Content-Type", "image/png");
            ex.sendResponseHeaders(200, 0); // chunked — 길이를 밝히지 않아도 읽으며 센다
            try (OutputStream o = ex.getResponseBody()) {
                o.write(FileApiTest.PNG);
                byte[] mb = new byte[1024 * 1024];
                for (int i = 0; i < 21; i++) o.write(mb);
            } catch (Exception ignored) {
                // 서버가 끊음
            }
        });
        server.createContext("/to-evil", ex -> {
            ex.getResponseHeaders().add("Location", "http://evil.example.com/a.png");
            ex.sendResponseHeaders(302, -1);
            ex.close();
        });
        server.createContext("/loop", ex -> {
            ex.getResponseHeaders().add("Location", "/loop");
            ex.sendResponseHeaders(302, -1);
            ex.close();
        });
        server.createContext("/missing.png", ex -> {
            ex.sendResponseHeaders(404, -1);
            ex.close();
        });
        server.start();
        base = "http://127.0.0.1:" + server.getAddress().getPort();
    }

    @AfterAll
    static void stopServer() {
        server.stop(0);
    }

    @BeforeEach
    void allowLocalDomain() {
        jdbc.update("UPDATE site_settings SET image_import_domains = '[\"127.0.0.1\"]'::jsonb WHERE id = 1");
    }

    private MockHttpSession admin() throws Exception {
        return (MockHttpSession) mvc.perform(post("/api/admin/auth/login").with(csrf()).contentType(MediaType.APPLICATION_JSON)
            .content("{\"username\":\"admin\",\"password\":\"admin1234!\"}")).andReturn().getRequest().getSession(false);
    }

    private ResultActions importUrl(MockHttpSession s, String url) throws Exception {
        return mvc.perform(post("/api/admin/files/import").with(csrf()).session(s).contentType(MediaType.APPLICATION_JSON)
            .content(json.writeValueAsString(java.util.Map.of("url", url))));
    }

    @Test
    void 허용_도메인의_이미지를_가져와_저장한다() throws Exception {
        MockHttpSession s = admin();
        JsonNode file = json.readTree(importUrl(s, base + "/img/%EC%84%BC%ED%84%B0").andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        assertThat(file.get("id").asText()).startsWith("im-");
        assertThat(file.get("name").asText()).isEqualTo("센터.png");
        assertThat(mvc.perform(get(file.get("url").asText()).session(s)).andReturn().getResponse().getContentAsByteArray()).isEqualTo(FileApiTest.PNG);
    }

    @Test
    void 실패_사유는_400_안내() throws Exception {
        MockHttpSession s = admin();
        importUrl(s, base + "/fake.png").andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("파일 내용이 PNG 형식이 아닙니다. 확장자만 바꾼 파일은 올릴 수 없습니다."));
        importUrl(s, base + "/huge.png").andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("이미지 하나는 20MB 이하만 가져올 수 있습니다."));
        importUrl(s, base + "/to-evil").andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value("허용하지 않은 도메인(evil.example.com)입니다. 사이트 설정에서 가져올 도메인을 추가하세요."));
        importUrl(s, base + "/loop").andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("주소 이동(리다이렉트)이 너무 많습니다."));
        importUrl(s, base + "/missing.png").andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("원본 서버가 404로 응답했습니다."));
        importUrl(s, "not a url").andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("주소 형식이 올바르지 않습니다."));
        importUrl(s, "https://other.example.com/a.png").andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.startsWith("허용하지 않은 도메인(other.example.com)")));
        importUrl(s, "http://user:pw@127.0.0.1/a.png").andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("계정 정보가 든 주소는 가져올 수 없습니다."));
        importUrl(s, "ftp://127.0.0.1/a.png").andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").value("https 주소의 이미지만 가져올 수 있습니다."));
    }
}
