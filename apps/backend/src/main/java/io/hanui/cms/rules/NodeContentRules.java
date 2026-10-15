package io.hanui.cms.rules;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.common.ApiException;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Node 도우미 호출 — 같은 묶음 안의 내부 주소(HANUI_RULES_URL, 기본 http://127.0.0.1:4030)로만.
 * 도우미가 없거나 느리면 503(잠시 후 다시) — 정리하지 않은 본문을 저장하지 않는다. 상태 확인(/actuator/health)은 DEGRADED(200).
 * 도우미가 본문 모양을 거부하면(422 너무 깊은 겹침, 413 너무 큼) 400 fieldErrors.body.
 */
@Component("rules")
public class NodeContentRules implements ContentRules, HealthIndicator {

    private static final Logger log = LoggerFactory.getLogger(NodeContentRules.class);
    static final String UNAVAILABLE = "본문 정리 기능을 잠시 쓸 수 없습니다. 잠시 후 다시 시도해 주세요.";

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    private final ObjectMapper json;
    private final URI base;
    private final String token;

    public NodeContentRules(ObjectMapper json, @Value("${hanui.rules.url:http://127.0.0.1:4030}") String url,
                            @Value("${hanui.rules.token:}") String token) {
        this.json = json;
        this.base = URI.create(url.endsWith("/") ? url : url + "/");
        this.token = token;
    }

    @Override
    public Sanitized sanitize(String html, String style, Set<String> existingFileIds) {
        Sanitized result = call("sanitize", Map.of("html", html, "style", style, "existingFileIds", existingFileIds), Sanitized.class);
        if (result.html() == null || result.compareKey() == null || result.fileRefs() == null) {
            log.error("본문 규칙 도우미 응답에 칸이 빠졌습니다 — 도우미와 백엔드 버전이 맞는지 확인하세요 (packages/api/src/rules)");
            throw unavailable();
        }
        return result;
    }

    @Override
    public CheckResult check(String html, Set<String> uploadedFileIds) {
        return call("check", Map.of("html", html, "uploadedFileIds", uploadedFileIds), CheckResult.class);
    }

    @Override
    public SiteCssResult siteCss(List<Map<String, String>> sources, double remBase, Double textBase, String wrapper, Map<String, String> assets) {
        Map<String, Object> body = new java.util.HashMap<>();
        body.put("sources", sources);
        body.put("remBase", remBase);
        if (textBase != null) body.put("textBase", textBase);
        body.put("wrapper", wrapper);
        body.put("assets", assets);
        SiteCssResult r = call("site-css", body, SiteCssResult.class, false);
        if (r.css() == null || r.images() == null || r.missingImages() == null || r.removed() == null || r.classes() == null) {
            log.error("본문 규칙 도우미 응답에 칸이 빠졌습니다 — 도우미와 백엔드 버전이 맞는지 확인하세요 (packages/api/src/rules)");
            throw unavailable();
        }
        return r;
    }

    private <T> T call(String path, Object body, Class<T> type) {
        return call(path, body, type, true);
    }

    /** bodyField: 입력 오류를 본문 칸 오류(fieldErrors.body)로 낼지, 안내 문구 하나(message)로 낼지 */
    private <T> T call(String path, Object body, Class<T> type, boolean bodyField) {
        try {
            HttpRequest.Builder req = HttpRequest.newBuilder(base.resolve(path)).timeout(Duration.ofSeconds(10))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofByteArray(json.writeValueAsBytes(body)));
            if (!token.isEmpty()) req.header("X-Rules-Token", token);
            HttpResponse<byte[]> res = http.send(req.build(), HttpResponse.BodyHandlers.ofByteArray());
            if (res.statusCode() == 422 || res.statusCode() == 413) {
                // 본문 모양이 규칙상 처리할 수 없음(너무 깊은 겹침·너무 큼) — 사용자가 고칠 입력 오류
                String message = res.statusCode() == 413 ? "본문이 너무 큽니다." : json.readTree(res.body()).path("message").asText("본문을 처리할 수 없습니다.");
                throw bodyField ? ApiException.invalid(Map.of("body", message)) : new ApiException(HttpStatus.BAD_REQUEST, message);
            }
            if (res.statusCode() != 200) {
                // 응답 본문은 남기지 않는다(본문 일부가 섞일 수 있음) — 상태 코드만
                log.error("본문 규칙 도우미가 {} 오류로 답했습니다", res.statusCode());
                throw unavailable();
            }
            return json.readValue(res.body(), type);
        } catch (IOException e) {
            log.error("본문 규칙 도우미에 연결하지 못했습니다 (hanui.rules.url 확인)", e);
            throw unavailable();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw unavailable();
        }
    }

    private static ApiException unavailable() {
        return new ApiException(HttpStatus.SERVICE_UNAVAILABLE, UNAVAILABLE).retryAfter(30);
    }

    /** 도우미가 없으면 글 저장·게시만 안 된다 — 로그인·공개 조회는 되므로 DOWN(서버 교체 대상)이 아니라 DEGRADED(200) */
    private static Health degraded() {
        return Health.status("DEGRADED").withDetail("rules", "본문 규칙 도우미에 연결할 수 없음").build();
    }

    /** 상태 확인 — 도우미가 꺼져 있으면 DEGRADED */
    @Override
    public Health health() {
        try {
            HttpResponse<Void> res = http.send(HttpRequest.newBuilder(base.resolve("health")).timeout(Duration.ofSeconds(2)).GET().build(),
                HttpResponse.BodyHandlers.discarding());
            return res.statusCode() == 200 ? Health.up().build() : degraded();
        } catch (IOException e) {
            return degraded();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return degraded();
        }
    }
}
