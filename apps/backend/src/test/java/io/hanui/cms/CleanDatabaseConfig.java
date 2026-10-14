package io.hanui.cms;

import org.springframework.boot.autoconfigure.flyway.FlywayMigrationStrategy;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;

/** 테스트는 매번 빈 DB에서 시작한다 (hanui_cms_test만 — 이전 실행이 남긴 계정·잠금이 결과를 바꾸지 않게) */
@TestConfiguration
public class CleanDatabaseConfig {

    static {
        RulesHelperForTests.ensureStarted(); // 게시글 등 본문 정리·검사에 필요
    }

    @Bean
    public FlywayMigrationStrategy cleanThenMigrate() {
        return flyway -> {
            flyway.clean();
            flyway.migrate();
        };
    }
}
