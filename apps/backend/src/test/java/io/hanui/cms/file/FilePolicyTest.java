package io.hanui.cms.file;

import static org.assertj.core.api.Assertions.assertThat;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.file.service.FilePolicy;
import java.net.InetAddress;
import java.nio.file.Path;
import java.util.HexFormat;
import org.junit.jupiter.api.Test;

/** 파일 규칙이 화면·mock 기준(packages/api/fixtures/file-policy.json)과 같은지 + 이름 정리 */
class FilePolicyTest {

    @Test
    void 형식_크기_시그니처가_정답_예제와_같다() throws Exception {
        JsonNode cases = new ObjectMapper().readTree(Path.of("../../packages/api/fixtures/file-policy.json").toFile()).get("cases");
        assertThat(cases.size()).isGreaterThan(20);
        for (JsonNode c : cases) {
            String expected = c.get("result").isNull() ? null : c.get("result").asText();
            String actual = "check".equals(c.get("type").asText())
                ? FilePolicy.checkFile(c.get("file").asText(), c.get("size").asLong(), c.has("kinds") && c.get("kinds").size() == 1)
                : FilePolicy.checkSignature(c.get("file").asText(), HexFormat.of().parseHex(c.get("head").asText()));
            assertThat(actual).as(c.get("type").asText() + " " + c.get("name").asText()).isEqualTo(expected);
        }
    }

    @Test
    void 이름은_파일_이름만_제어_문자_빼고_255자까지() {
        assertThat(FilePolicy.baseName("폴더/하위/사진.png")).isEqualTo("사진.png");
        assertThat(FilePolicy.baseName("C:\\\\Users\\\\a\\\\문서.hwp")).isEqualTo("문서.hwp");
        assertThat(FilePolicy.baseName("a\u0000b\u202e.png")).isEqualTo("a_b_.png");
        String longName = FilePolicy.baseName("가".repeat(400) + ".pdf");
        assertThat(longName).hasSizeLessThanOrEqualTo(255).endsWith(".pdf");
        assertThat(FilePolicy.baseName("")).isEqualTo("file");
        // 긴 확장자도 오류 없이 255자로 (독립 검토: 예전엔 500)
        assertThat(FilePolicy.baseName("a." + "x".repeat(300))).hasSize(255);
        // 대리 쌍(이모지)이 갈라지지 않게
        String emoji = FilePolicy.baseName("😀".repeat(200) + ".png");
        assertThat(emoji).endsWith(".png");
        assertThat(Character.isHighSurrogate(emoji.charAt(emoji.length() - 5))).isFalse();
    }

    @Test
    void 내부망_주소_판정() throws Exception {
        for (String ip : new String[] {"10.0.0.1", "172.16.0.1", "172.31.255.255", "192.168.1.1", "127.0.0.1", "169.254.169.254", "100.64.0.1",
            "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "fc00::1", "fd12::1", "fe80::1", "::ffff:127.0.0.1", "::",
            "::127.0.0.1", "::10.0.0.1", "2002:7f00:1::", "2002:c0a8:101::1", "2001::1", "64:ff9b:1::a00:1"}) {
            assertThat(isPrivate(InetAddress.getByName(ip))).as(ip).isTrue();
        }
        for (String ip : new String[] {"8.8.8.8", "211.234.1.1", "172.32.0.1", "2606:4700::1111", "2002:808:808::1"}) {
            assertThat(isPrivate(InetAddress.getByName(ip))).as(ip).isFalse();
        }
    }

    @Test
    void 남은_임시_파일은_1시간이_지나면_정리() throws Exception {
        java.nio.file.Path dir = java.nio.file.Files.createTempDirectory("hanui-store");
        var storage = new io.hanui.cms.file.service.impl.FileStorage(dir.toString());
        java.nio.file.Path old = storage.newTemp();
        java.nio.file.Path fresh = storage.newTemp();
        java.nio.file.Files.setLastModifiedTime(old, java.nio.file.attribute.FileTime.from(java.time.Instant.now().minus(java.time.Duration.ofHours(2))));
        storage.cleanTemps();
        assertThat(old).doesNotExist();
        assertThat(fresh).exists();
    }

    private static boolean isPrivate(InetAddress a) throws Exception {
        var m = Class.forName("io.hanui.cms.file.service.impl.ImageImporter").getDeclaredMethod("isPrivate", InetAddress.class);
        m.setAccessible(true);
        return (boolean) m.invoke(null, a);
    }
}
