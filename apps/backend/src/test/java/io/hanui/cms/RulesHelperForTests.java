package io.hanui.cms;

import java.io.File;
import java.net.ServerSocket;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

/**
 * 테스트용 본문 규칙 도우미 — 테스트 실행마다 지금 코드로 새로 띄운다(빈 포트, 예전에 떠 있던 도우미를 재사용하지 않게).
 * 주소는 시스템 속성 hanui.rules.url로 넘기고, JVM이 끝날 때 끈다 (packages/api/src/rules/server.ts, node 필요).
 */
public final class RulesHelperForTests {

    private static String url;

    private RulesHelperForTests() {}

    public static synchronized void ensureStarted() {
        if (url != null) return;
        try {
            int port;
            try (ServerSocket socket = new ServerSocket(0)) {
                port = socket.getLocalPort();
            }
            ProcessBuilder pb = new ProcessBuilder("node", "src/rules/server.ts").directory(new File("../../packages/api")).inheritIO();
            pb.environment().put("HANUI_RULES_PORT", String.valueOf(port));
            pb.environment().put("HANUI_RULES_WORKERS", "2");
            Process process = pb.start();
            Runtime.getRuntime().addShutdownHook(new Thread(process::destroy));
            String base = "http://127.0.0.1:" + port;
            for (int i = 0; i < 100 && !healthy(base); i++) Thread.sleep(100);
            if (!healthy(base)) throw new IllegalStateException("본문 규칙 도우미를 띄우지 못했습니다 (node 필요)");
            url = base;
            System.setProperty("hanui.rules.url", base);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("본문 규칙 도우미를 띄우지 못했습니다", e);
        } catch (java.io.IOException e) {
            throw new IllegalStateException("본문 규칙 도우미를 띄우지 못했습니다 (node 필요)", e);
        }
    }

    private static boolean healthy(String base) {
        try {
            return HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(base + "/health"))
                .timeout(Duration.ofSeconds(1)).build(), HttpResponse.BodyHandlers.discarding()).statusCode() == 200;
        } catch (java.io.IOException e) {
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }
}
