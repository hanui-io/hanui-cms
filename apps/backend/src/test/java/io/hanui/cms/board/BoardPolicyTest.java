package io.hanui.cms.board;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.board.service.BoardPolicy;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** 게시판 입력 규칙이 화면·mock 기준(packages/api/fixtures/board-validation.json)과 같은지 */
class BoardPolicyTest {

    private final ObjectMapper json = new ObjectMapper();

    @Test
    void 정리와_오류가_정답_예제와_같다() throws Exception {
        JsonNode cases = json.readTree(Path.of("../../packages/api/fixtures/board-validation.json").toFile()).get("cases");
        assertThat(cases.size()).isGreaterThan(5);
        for (JsonNode c : cases) {
            JsonNode body = c.get("body");
            List<String> raw = new ArrayList<>();
            body.get("categories").forEach(n -> raw.add(n.asText()));
            String key = body.get("key").asText().strip();
            String name = body.get("name").asText().strip();
            Integer listSize = body.get("listSize").asInt();
            String listType = BoardPolicy.normalizeListType(body.has("listType") ? body.get("listType").asText() : null);
            List<String> categories = BoardPolicy.normalizeCategories(raw);

            JsonNode input = c.get("input");
            assertThat(key).as(c.get("name").asText()).isEqualTo(input.get("key").asText());
            assertThat(name).as(c.get("name").asText()).isEqualTo(input.get("name").asText());
            assertThat(categories).as(c.get("name").asText()).isEqualTo(json.convertValue(input.get("categories"), List.class));
            assertThat(listType).as(c.get("name").asText()).isEqualTo(input.get("listType").asText());

            Map<?, ?> create = json.convertValue(c.get("createErrors"), Map.class);
            Map<?, ?> update = json.convertValue(c.get("updateErrors"), Map.class);
            assertThat(BoardPolicy.validate(key, name, listSize, listType, categories, true)).as("추가: " + c.get("name").asText()).isEqualTo(create);
            assertThat(BoardPolicy.validate(null, name, listSize, listType, categories, false)).as("수정: " + c.get("name").asText()).isEqualTo(update);
        }
    }
}
