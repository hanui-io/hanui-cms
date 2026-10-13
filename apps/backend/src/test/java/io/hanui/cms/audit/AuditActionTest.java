package io.hanui.cms.audit;

import static org.assertj.core.api.Assertions.assertThat;

import io.hanui.cms.audit.service.AuditAction;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

/** 행동·분류가 관리자 화면 기준(packages/api/src/audit-labels.ts)과 같은지 */
class AuditActionTest {

    @Test
    void 행동과_분류가_audit_labels와_같다() throws Exception {
        String ts = Files.readString(Path.of("../../packages/api/src/audit-labels.ts"));
        Matcher m = Pattern.compile("'?([\\w.-]+)'?: \\{ label: '[^']*', category: '(\\w+)' }").matcher(ts);
        Map<String, String> expected = new LinkedHashMap<>();
        while (m.find()) expected.put(m.group(1), m.group(2));
        Map<String, String> actual = Arrays.stream(AuditAction.values())
            .collect(Collectors.toMap(AuditAction::key, AuditAction::category, (a, b) -> a, LinkedHashMap::new));
        assertThat(expected).isNotEmpty();
        assertThat(actual).containsExactlyEntriesOf(expected);
    }
}
