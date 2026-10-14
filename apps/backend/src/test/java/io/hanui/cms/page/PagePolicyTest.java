package io.hanui.cms.page;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.page.service.PagePolicy;
import java.nio.file.Path;
import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** 페이지 규칙이 화면·mock 기준(packages/api/fixtures/page-validation.json)과 같은지 */
class PagePolicyTest {

    private final ObjectMapper json = new ObjectMapper();

    @Test
    void 템플릿_정의_저장_게시_추가_검증이_정답_예제와_같다() throws Exception {
        JsonNode cases = json.readTree(Path.of("../../packages/api/fixtures/page-validation.json").toFile()).get("cases");
        // 템플릿 정의(칸·필수·본문 필수·이름)
        JsonNode templates = cases.get("templates");
        assertThat(templates.size()).isEqualTo(PagePolicy.TEMPLATES.size());
        templates.fields().forEachRemaining(e -> {
            PagePolicy.Template t = PagePolicy.TEMPLATES.get(e.getKey());
            assertThat(t).as(e.getKey()).isNotNull();
            assertThat(t.label()).isEqualTo(e.getValue().get("label").asText());
            assertThat(t.bodyRequired()).isEqualTo(e.getValue().get("bodyRequired").asBoolean());
            assertThat(t.bodyLabel()).isEqualTo(e.getValue().get("bodyLabel").asText());
            assertThat(t.fields()).hasSize(e.getValue().get("fields").size());
            for (int i = 0; i < t.fields().size(); i++) {
                JsonNode f = e.getValue().get("fields").get(i);
                assertThat(t.fields().get(i).key()).isEqualTo(f.get("key").asText());
                assertThat(t.fields().get(i).label()).isEqualTo(f.get("label").asText());
                assertThat(t.fields().get(i).kind()).isEqualTo(f.get("kind").asText());
                assertThat(t.fields().get(i).required()).isEqualTo(f.path("required").asBoolean(false));
            }
        });
        for (JsonNode c : cases.get("save")) {
            Map<String, String> fields = new LinkedHashMap<>();
            c.get("fields").fields().forEachRemaining(e -> fields.put(e.getKey(), e.getValue().asText()));
            String template = c.get("template").asText();
            boolean empty = isEmptyBody(c.get("bodyHtml").asText());
            assertThat(PagePolicy.validate(c.get("title").asText(), fields, template, false, empty)).as("저장 " + c.get("name").asText())
                .isEqualTo(json.convertValue(c.get("draftErrors"), Map.class));
            assertThat(PagePolicy.validate(c.get("title").asText(), fields, template, true, empty)).as("게시 " + c.get("name").asText())
                .isEqualTo(json.convertValue(c.get("publishErrors"), Map.class));
        }
        for (JsonNode c : cases.get("create")) {
            String path = PagePolicy.normalizePath(c.get("path").asText());
            assertThat(path).as(c.get("name").asText()).isEqualTo(c.get("normalizedPath").asText());
            assertThat(PagePolicy.validateCreate(path, c.get("title").asText(), c.get("template").asText())).as("추가 " + c.get("name").asText())
                .isEqualTo(json.convertValue(c.get("errors"), Map.class));
        }
    }

    /** 시험용 — 실제로는 Node 도우미가 판정(post-validation isEmptyBody와 같은 식) */
    private static boolean isEmptyBody(String html) {
        return !html.matches("(?is).*<(img|table)\\b.*") && html.replaceAll("<[^>]+>", "").replaceAll("&nbsp;|\\s", "").isEmpty();
    }
}
