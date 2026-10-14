package io.hanui.cms.file.service.impl;

import io.hanui.cms.common.ApiException;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.URLDecoder;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.apache.hc.client5.http.classic.methods.HttpGet;
import org.apache.hc.client5.http.config.ConnectionConfig;
import org.apache.hc.client5.http.config.RequestConfig;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.client5.http.impl.classic.HttpClients;
import org.apache.hc.client5.http.impl.io.PoolingHttpClientConnectionManagerBuilder;
import org.apache.hc.client5.http.SystemDefaultDnsResolver;
import org.apache.hc.core5.http.Header;
import org.apache.hc.core5.util.Timeout;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 외부 이미지 가져오기 (기존 누리집 HTML 이전) — 서버가 대신 요청하므로 내부망을 찌르는 요청(SSRF)을 막는다 (계약 importImage).
 * - 사이트 설정 imageImportDomains(하위 도메인 포함)의 https 주소만, 계정 정보가 든 주소 거부
 * - DNS로 확인한 주소가 하나라도 내부망(사설·루프백·링크 로컬·CGNAT·멀티캐스트 등)이면 거부
 * - 확인한 주소로만 연결한다(연결 때 DNS를 다시 묻지 않음 — DNS rebinding 방지), 프록시 없이
 * - 리다이렉트는 3번까지, 이동한 주소도 같은 검사. 전체 10초, 20MB까지 읽으며 센다
 */
@Component
public class ImageImporter {

    static final int MAX_REDIRECTS = 3;
    static final long TIMEOUT_MS = 10_000;
    private static final Map<String, String> IMAGE_TYPES = Map.of("image/png", "png", "image/jpeg", "jpg", "image/webp", "webp", "image/gif", "gif");
    private static final ScheduledExecutorService WATCHDOG = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "image-import-watchdog");
        t.setDaemon(true);
        return t;
    });

    private final boolean allowLocal;

    /** hanui.import.allow-local=true는 시험 전용 — 로컬 http 시험 서버에서 가져오기 허용 (mock MOCK_IMPORT_ALLOW_LOCAL과 같음) */
    public ImageImporter(@Value("${hanui.import.allow-local:false}") boolean allowLocal) {
        this.allowLocal = allowLocal;
    }

    /** 가져온 내용(임시 파일)과 파일 이름 */
    public record Fetched(Path temp, String name, long size) {}

    public Fetched fetch(String raw, List<String> allowedDomains, FileStorage storage) {
        URI target = parse(raw);
        long deadline = System.currentTimeMillis() + TIMEOUT_MS;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            String scheme = target.getScheme() == null ? "" : target.getScheme().toLowerCase(Locale.ROOT);
            if (!"https".equals(scheme) && !(allowLocal && "http".equals(scheme))) throw fail("https 주소의 이미지만 가져올 수 있습니다.");
            if (target.getRawUserInfo() != null) throw fail("계정 정보가 든 주소는 가져올 수 없습니다.");
            String host = target.getHost() == null ? "" : target.getHost().toLowerCase(Locale.ROOT);
            if (host.isEmpty()) throw fail("주소 형식이 올바르지 않습니다.");
            String bareHost = host.startsWith("[") ? host.substring(1, host.length() - 1) : host;
            if (allowedDomains.stream().noneMatch(d -> bareHost.equals(d) || bareHost.endsWith("." + d))) {
                throw fail("허용하지 않은 도메인(" + bareHost + ")입니다. 사이트 설정에서 가져올 도메인을 추가하세요.");
            }
            InetAddress[] addresses = lookup(bareHost, deadline - System.currentTimeMillis());
            if (!allowLocal) for (InetAddress a : addresses) if (isPrivate(a)) throw fail("내부망 주소의 이미지는 가져올 수 없습니다.");

            long remaining = deadline - System.currentTimeMillis();
            if (remaining <= 0) throw fail("원본 서버에 연결하지 못했습니다(응답 없음·시간 초과).");
            Result result = request(target, bareHost, addresses, remaining, storage);
            if (result.location() != null) {
                try {
                    target = target.resolve(new URI(result.location().trim()));
                } catch (URISyntaxException e) {
                    throw fail("이동한 주소의 형식이 올바르지 않습니다.");
                }
                continue;
            }
            return name(target, result);
        }
        throw fail("주소 이동(리다이렉트)이 너무 많습니다.");
    }

    private record Result(String location, Path temp, long size, String contentType) {}

    /** DNS 조회도 전체 10초 안에서 — 느린 DNS가 시간 제한을 넘기지 않게 */
    private static InetAddress[] lookup(String host, long remainingMs) {
        if (remainingMs <= 0) throw fail("원본 서버에 연결하지 못했습니다(응답 없음·시간 초과).");
        java.util.concurrent.CompletableFuture<InetAddress[]> f = java.util.concurrent.CompletableFuture.supplyAsync(() -> {
            try {
                return InetAddress.getAllByName(host);
            } catch (UnknownHostException e) {
                throw new java.util.concurrent.CompletionException(e);
            }
        });
        try {
            return f.get(remainingMs, TimeUnit.MILLISECONDS);
        } catch (java.util.concurrent.TimeoutException e) {
            f.cancel(true);
            throw fail("도메인(" + host + ")을 찾지 못했습니다(시간 초과).");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw fail("도메인(" + host + ")을 찾을 수 없습니다.");
        } catch (java.util.concurrent.ExecutionException e) {
            throw fail("도메인(" + host + ")을 찾을 수 없습니다.");
        }
    }

    /** 확인한 주소로만 연결 — 연결 단계의 DNS 조회를 이 주소로 고정한다. 응답 헤더 줄 길이·개수도 제한 */
    private Result request(URI target, String host, InetAddress[] pinned, long timeoutMs, FileStorage storage) {
        PinnedDns resolver = new PinnedDns(host, pinned);
        Timeout timeout = Timeout.ofMilliseconds(Math.max(1, timeoutMs));
        var connections = org.apache.hc.client5.http.impl.io.ManagedHttpClientConnectionFactory.builder()
            .http1Config(org.apache.hc.core5.http.config.Http1Config.custom().setMaxLineLength(8192).setMaxHeaderCount(100).build())
            .build();
        Path temp = null;
        try (CloseableHttpClient client = HttpClients.custom()
            .setConnectionManager(PoolingHttpClientConnectionManagerBuilder.create().setDnsResolver(resolver).setConnectionFactory(connections)
                .setDefaultConnectionConfig(ConnectionConfig.custom().setConnectTimeout(timeout).setSocketTimeout(timeout).build()).build())
            .setDefaultRequestConfig(RequestConfig.custom().setRedirectsEnabled(false).setResponseTimeout(timeout).build())
            // 시스템 프록시 설정을 읽지 않는다(useSystemProperties 안 씀) — 확인한 주소로 직접 연결
            .disableAutomaticRetries().disableCookieManagement().disableRedirectHandling().build()) {
            HttpGet get = new HttpGet(target);
            get.setHeader("Accept", "image/*");
            get.setHeader("User-Agent", "hanui-cms-image-import");
            // 전체 시간 제한 — 느리게 조금씩 보내는 서버도 끊는다
            ScheduledFuture<?> watchdog = WATCHDOG.schedule(get::cancel, timeoutMs, TimeUnit.MILLISECONDS);
            // executeOpen: 리다이렉트 응답의 본문은 읽지 않고 닫는다(크기 제한 없는 소모 방지)
            try (var response = client.executeOpen(null, get, null)) {
                int status = response.getCode();
                Header location = response.getFirstHeader("Location");
                if (status >= 300 && status < 400 && location != null) return new Result(location.getValue(), null, 0, null);
                if (status < 200 || status >= 300 || response.getEntity() == null) throw fail("원본 서버가 " + status + "로 응답했습니다.");
                Header type = response.getFirstHeader("Content-Type");
                temp = storage.newTemp();
                long size = 0;
                try (InputStream in = response.getEntity().getContent(); var out = Files.newOutputStream(temp)) {
                    byte[] buf = new byte[8192];
                    for (int n; (n = in.read(buf)) > 0; ) {
                        size += n;
                        if (size > io.hanui.cms.file.service.FilePolicy.MAX_FILE_SIZE) throw fail("이미지 하나는 20MB 이하만 가져올 수 있습니다.");
                        out.write(buf, 0, n);
                    }
                }
                Result result = new Result(null, temp, size, type == null ? "" : type.getValue());
                temp = null; // 호출자에게 넘김
                return result;
            } finally {
                watchdog.cancel(false);
            }
        } catch (ApiException e) {
            throw e;
        } catch (IOException | RuntimeException e) {
            throw fail("원본 서버에 연결하지 못했습니다(응답 없음·시간 초과).");
        } finally {
            storage.discard(temp); // 실패하면 받던 임시 파일을 지운다
        }
    }

    /** 파일 이름: 주소의 마지막 부분. 확장자가 없거나 이미지가 아니면 응답 형식으로 붙인다 (mock과 같음) */
    private static Fetched name(URI target, Result r) {
        String path = target.getRawPath() == null ? "" : target.getRawPath();
        String last = path.substring(path.lastIndexOf('/') + 1);
        String name;
        try {
            name = URLDecoder.decode(last.replace("+", "%2B"), StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            name = last;
        }
        name = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
        if (name.length() > 100) name = name.substring(0, 100);
        if (name.isEmpty()) name = "image";
        String type = r.contentType().split(";")[0].trim().toLowerCase(Locale.ROOT);
        String ext = io.hanui.cms.file.service.FilePolicy.extensionOf(name);
        if (!io.hanui.cms.file.service.FilePolicy.IMAGE.contains(ext) && IMAGE_TYPES.containsKey(type)) name = name + "." + IMAGE_TYPES.get(type);
        return new Fetched(r.temp(), name, r.size());
    }

    private static URI parse(String raw) {
        if (raw == null || raw.isBlank() || raw.length() > 2048) throw fail("주소 형식이 올바르지 않습니다.");
        try {
            URI uri = new URI(raw.trim());
            if (!uri.isAbsolute()) throw fail("주소 형식이 올바르지 않습니다.");
            return uri;
        } catch (URISyntaxException e) {
            throw fail("주소 형식이 올바르지 않습니다.");
        }
    }

    /** 내부망·특수 주소 (mock isPrivateAddress + 예약 대역) */
    static boolean isPrivate(InetAddress a) {
        if (a.isAnyLocalAddress() || a.isLoopbackAddress() || a.isLinkLocalAddress() || a.isSiteLocalAddress() || a.isMulticastAddress()) return true;
        byte[] b = a.getAddress();
        if (a instanceof Inet4Address) {
            int x = b[0] & 0xff;
            int y = b[1] & 0xff;
            return x == 0 || x == 10 || x == 127 || (x == 100 && y >= 64 && y <= 127) || (x == 169 && y == 254) || (x == 172 && y >= 16 && y <= 31)
                || (x == 192 && y == 168) || (x == 192 && y == 0 && (b[2] & 0xff) == 0) || (x == 198 && (y == 18 || y == 19)) || x >= 224;
        }
        if (a instanceof Inet6Address) {
            int x = b[0] & 0xff;
            if ((x & 0xfe) == 0xfc) return true; // fc00::/7 고유 로컬
            if (x == 0xfe && (b[1] & 0xc0) == 0x80) return true; // fe80::/10
            // ::ffff:a.b.c.d (IPv4 대응) — Java가 보통 Inet4Address로 바꾸지만 남은 경우
            boolean mapped = true;
            for (int i = 0; i < 10; i++) if (b[i] != 0) mapped = false;
            if (mapped && (b[10] & 0xff) == 0xff && (b[11] & 0xff) == 0xff) {
                try {
                    return isPrivate(InetAddress.getByAddress(new byte[] {b[12], b[13], b[14], b[15]}));
                } catch (UnknownHostException e) {
                    return true;
                }
            }
            // ::a.b.c.d (IPv4 호환, 옛 형식) — 안의 IPv4로 다시 판정
            boolean compatible = true;
            for (int i = 0; i < 12; i++) if (b[i] != 0) compatible = false;
            if (compatible) {
                try {
                    return isPrivate(InetAddress.getByAddress(new byte[] {b[12], b[13], b[14], b[15]}));
                } catch (UnknownHostException e) {
                    return true;
                }
            }
            // 2002::/16 (6to4) — 안에 든 IPv4로 다시 판정
            if (x == 0x20 && (b[1] & 0xff) == 0x02) {
                try {
                    return isPrivate(InetAddress.getByAddress(new byte[] {b[2], b[3], b[4], b[5]}));
                } catch (UnknownHostException e) {
                    return true;
                }
            }
            if (x == 0x20 && (b[1] & 0xff) == 0x01 && b[2] == 0 && b[3] == 0) return true; // 2001::/32 Teredo
            if (x == 0x20 && (b[1] & 0xff) == 0x01 && (b[2] & 0xff) == 0x0d && (b[3] & 0xff) == 0xb8) return true; // 2001:db8::/32 문서용
            if (x == 0x00 && (b[1] & 0xff) == 0x64 && (b[2] & 0xff) == 0xff && (b[3] & 0xff) == 0x9b && b[4] == 0 && (b[5] & 0xff) == 0x01) return true; // 64:ff9b:1::/48 로컬 NAT64
            if (x == 0x00 && (b[1] & 0xff) == 0x64 && (b[2] & 0xff) == 0xff && (b[3] & 0xff) == 0x9b) return true; // 64:ff9b::/96 NAT64
        }
        return false;
    }

    /** 연결 단계의 DNS 조회 — 미리 확인한 주소만 돌려준다(다시 묻지 않음) */
    private static final class PinnedDns extends SystemDefaultDnsResolver {
        private final String host;
        private final InetAddress[] pinned;

        PinnedDns(String host, InetAddress[] pinned) {
            this.host = host;
            this.pinned = pinned.clone();
        }

        @Override
        public InetAddress[] resolve(String name) throws UnknownHostException {
            if (name.equalsIgnoreCase(host)) return pinned.clone();
            throw new UnknownHostException(name);
        }
    }

    private static ApiException fail(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, message);
    }
}
