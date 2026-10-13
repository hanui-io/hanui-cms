package io.hanui.cms;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * HANUI CMS 백엔드 — API 계약(packages/api/openapi.yaml 1.0.0)을 구현한다.
 * 전자정부 표준프레임워크 5.0 실행환경(fdl-cmmn·psl-dataaccess) + PostgreSQL + MyBatis.
 */
@SpringBootApplication
@EnableScheduling
public class HanuiCmsApplication {

    public static void main(String[] args) {
        SpringApplication.run(HanuiCmsApplication.class, args);
    }
}
