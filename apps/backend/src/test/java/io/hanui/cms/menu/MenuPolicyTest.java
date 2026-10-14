package io.hanui.cms.menu;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.menu.service.MenuDtos.Group;
import io.hanui.cms.menu.service.MenuPolicy;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

/** 메뉴 규칙이 화면·mock 기준(packages/api/fixtures/menu-validation.json)과 같은지 + 정리 */
class MenuPolicyTest {

    private final ObjectMapper json = new ObjectMapper();

    @Test
    void 이름_분류_수_검증이_정답_예제와_같다() throws Exception {
        JsonNode cases = json.readTree(Path.of("../../packages/api/fixtures/menu-validation.json").toFile()).get("cases");
        for (JsonNode c : cases) {
            assertThat(MenuPolicy.validate(MenuPolicy.normalize(c.get("groups")))).as(c.get("name").asText())
                .isEqualTo(json.convertValue(c.get("errors"), Map.class));
        }
    }

    @Test
    void 정리는_공백_보이기_대상_종류_id를_맞춘다() throws Exception {
        JsonNode raw = json.readTree("""
            [{"id":"g-a","label":"  기관안내 ","items":[
               {"id":"i-1","label":" 소개 ","visible":false,"target":{"kind":"page","path":"about/overview"}},
               {"id":"i-1","label":"공지","target":{"kind":"board","key":"notices"}},
               {"label":"이상","target":{"kind":"evil","path":{"x":1}}}]},
             {"id":"g-a","label":"둘째","visible":"no","items":[]},
             {"id":"<script>","label":"셋째","items":[]}]""");
        List<Group> g = MenuPolicy.normalize(raw);
        assertThat(g.get(0).label()).isEqualTo("기관안내");
        assertThat(g.get(0).visible()).isTrue();
        assertThat(g.get(0).items().get(0).label()).isEqualTo("소개");
        assertThat(g.get(0).items().get(0).visible()).isFalse();
        assertThat(g.get(0).items().get(1).id()).isNotEqualTo("i-1"); // 겹치는 항목 id는 새로
        assertThat(g.get(0).items().get(1).target().key()).isEqualTo("notices");
        assertThat(g.get(0).items().get(2).target().kind()).isEqualTo("page"); // 모르는 종류는 페이지(mock과 같음)
        assertThat(g.get(0).items().get(2).target().path()).isEmpty();
        assertThat(g.get(1).id()).isNotEqualTo("g-a").startsWith("g-"); // 겹치는 분류 id는 새로
        assertThat(g.get(1).visible()).isTrue(); // false가 아니면 보임
        assertThat(g.get(2).id()).startsWith("g-").doesNotContain("<");
    }
}
