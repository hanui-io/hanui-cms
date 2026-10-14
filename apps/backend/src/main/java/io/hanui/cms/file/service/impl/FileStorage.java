package io.hanui.cms.file.service.impl;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * 파일 내용 저장소 — HANUI_DATA_DIR/files/{id} (웹 루트 밖, 실행 권한 없음).
 * id는 형식(^[A-Za-z0-9_-]{1,80}$)을 확인한 뒤에만 경로로 쓴다(경로 조작 차단). 쓰기는 임시 파일 → 이동(바꾸기 중에 읽어도 깨진 파일을 주지 않게).
 */
@Component
public class FileStorage {

    public static final Pattern ID = Pattern.compile("^[A-Za-z0-9_-]{1,80}$");

    private final Path root;

    public FileStorage(@Value("${hanui.data-dir:./data}") String dataDir) {
        this.root = Path.of(dataDir).toAbsolutePath().normalize().resolve("files");
    }

    public Path pathOf(String id) {
        if (id == null || !ID.matcher(id).matches()) throw new IllegalArgumentException("잘못된 파일 id");
        return root.resolve(id);
    }

    /** 임시 위치에 먼저 받는다 (검사 뒤 put으로 확정) */
    public Path receive(InputStream in) throws IOException {
        Path temp = newTemp();
        try (in) {
            Files.copy(in, temp, StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            Files.deleteIfExists(temp);
            throw e;
        }
        return temp;
    }

    /** 저장소 안의 빈 임시 파일 (같은 디스크라 옮기기가 원자적) */
    public Path newTemp() throws IOException {
        Files.createDirectories(root);
        return Files.createTempFile(root, ".upload-", ".tmp");
    }

    /** 임시 파일을 id 자리로 옮긴다 (커밋 뒤에 부른다) (있으면 바꾼다) */
    public void put(Path temp, String id) throws IOException {
        Path target = pathOf(id);
        try {
            Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        } catch (AtomicMoveNotSupportedException e) {
            Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING);
        }
    }

    /** 남은 임시 파일 정리 — 올리기 도중 서버가 꺼지는 등으로 남은 1시간 넘은 .upload-*.tmp */
    @org.springframework.scheduling.annotation.Scheduled(initialDelay = 0, fixedDelay = 1, timeUnit = java.util.concurrent.TimeUnit.HOURS)
    public void cleanTemps() {
        if (!Files.isDirectory(root)) return;
        java.time.Instant cutoff = java.time.Instant.now().minus(java.time.Duration.ofHours(1));
        try (var list = Files.newDirectoryStream(root, ".upload-*.tmp")) {
            for (Path p : list) {
                try {
                    if (Files.getLastModifiedTime(p).toInstant().isBefore(cutoff)) Files.deleteIfExists(p);
                } catch (IOException ignored) {
                    // 다음 정리 때 다시
                }
            }
        } catch (IOException ignored) {
            // 다음 정리 때 다시
        }
    }

    public void discard(Path temp) {
        try {
            if (temp != null) Files.deleteIfExists(temp);
        } catch (IOException ignored) {
            // 임시 파일 정리 실패는 다음 정리에 맡긴다
        }
    }
}
