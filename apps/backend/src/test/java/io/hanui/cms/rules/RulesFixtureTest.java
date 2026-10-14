package io.hanui.cms.rules;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

/** 백엔드 → Node 도우미 연결이 정답 예제(packages/api/fixtures)와 같은 결과를 내는지 (계약 "규칙 코드는 하나") */
@SpringBootTest
@org.springframework.context.annotation.Import(io.hanui.cms.CleanDatabaseConfig.class)
@ActiveProfiles("test")
class RulesFixtureTest {

    @Autowired
    private ContentRules rules;

    private final ObjectMapper json = new ObjectMapper();

    private JsonNode cases(String name) throws Exception {
        return json.readTree(Path.of("../../packages/api/fixtures/" + name + ".json").toFile()).get("cases");
    }

    @Test
    void 정리_결과가_정답_예제와_같다() throws Exception {
        for (JsonNode c : cases("html-policy")) {
            assertThat(rules.sanitize(c.get("input").asText(), c.get("style").asText(), Set.of()).html()).as(c.get("name").asText())
                .isEqualTo(c.get("output").asText());
        }
        for (JsonNode c : cases("file-urls")) {
            Set<String> existing = new HashSet<>();
            c.get("existing").forEach(n -> existing.add(n.asText()));
            assertThat(rules.sanitize(c.get("input").asText(), "strict", existing).html()).as(c.get("name").asText()).isEqualTo(c.get("output").asText());
        }
    }

    @Test
    void 게시_전_검사가_정답_예제와_같다() throws Exception {
        Pattern ref = Pattern.compile("/files/([\\w-]+)");
        for (JsonNode c : cases("content-check")) {
            Set<String> uploaded = new HashSet<>();
            Matcher m = ref.matcher(c.get("html").asText());
            while (m.find()) uploaded.add(m.group(1));
            List<ContentRules.Issue> issues = rules.check(c.get("html").asText(), uploaded).issues();
            JsonNode expected = c.get("issues");
            assertThat(issues).as(c.get("name").asText()).hasSize(expected.size());
            for (int i = 0; i < issues.size(); i++) {
                assertThat(issues.get(i).rule()).isEqualTo(expected.get(i).get("rule").asText());
                assertThat(issues.get(i).severity()).isEqualTo(expected.get(i).get("severity").asText());
                assertThat((JsonNode) json.valueToTree(issues.get(i).path())).isEqualTo(expected.get(i).get("path"));
            }
        }
    }
}
