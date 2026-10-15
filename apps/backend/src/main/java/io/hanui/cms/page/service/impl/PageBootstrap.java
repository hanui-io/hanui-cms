package io.hanui.cms.page.service.impl;

import io.hanui.cms.page.service.PageService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** 예시 구성(hanui.sample-content=true — 개발·시험·시연)에서 페이지가 없으면 mock과 같은 시작 페이지를 만든다 — 운영은 기관별 구성으로 따로 */
@Component
@org.springframework.core.annotation.Order(20)
public class PageBootstrap implements ApplicationRunner {

    private final PageService pageService;
    private final boolean devData;

    public PageBootstrap(PageService pageService, @Value("${hanui.sample-content:false}") boolean devData) {
        this.pageService = pageService;
        this.devData = devData;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            pageService.bootstrapIfEmpty(devData);
        } catch (RuntimeException e) {
            // 본문 규칙 도우미가 아직 안 켜졌으면 건너뛴다 — 서버는 켜지고, 다음에 켤 때 다시 만든다
            org.slf4j.LoggerFactory.getLogger(PageBootstrap.class).warn("개발용 시작 페이지를 만들지 못했습니다(본문 규칙 도우미 확인 — pnpm rules).");
        }
    }
}
