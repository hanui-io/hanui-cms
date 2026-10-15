package io.hanui.cms.site;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.site.service.SettingsPolicy;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** 사이트 설정 규칙이 화면·mock 기준(packages/api/fixtures/settings-validation.json)과 같은지 */
class SettingsPolicyTest {

    private final ObjectMapper json = new ObjectMapper();

    @Test
    void 검증이_정답_예제와_같다() throws Exception {
        JsonNode cases = json.readTree(Path.of("../../packages/api/fixtures/settings-validation.json").toFile()).get("cases");
        assertThat(cases.size()).isGreaterThan(10);
        for (JsonNode c : cases) {
            JsonNode in = c.get("input");
            List<SettingsPolicy.Sns> sns = new ArrayList<>();
            in.get("sns").forEach(s -> sns.add(new SettingsPolicy.Sns(s.get("kind").asText(), s.get("url").asText())));
            List<String> domains = new ArrayList<>();
            in.get("imageImportDomains").forEach(d -> domains.add(d.asText()));
            JsonNode days = in.get("passwordMaxAgeDays");
            SettingsPolicy.Input input = new SettingsPolicy.Input(in.get("name").asText(), in.get("address").asText(), in.get("phone").asText(),
                in.get("hours").asText(), in.get("fax").asText(), in.get("copyright").asText(), in.get("identifier").asText(), sns,
                in.get("contentStyle").asText(), domains, days == null ? null : days.asDouble(), in.get("passwordExpiryAction").asText(), true);
            assertThat(SettingsPolicy.validate(input)).as(c.get("name").asText()).isEqualTo(json.convertValue(c.get("errors"), Map.class));
        }
    }
}
