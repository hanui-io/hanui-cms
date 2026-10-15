package io.hanui.cms.menu.service.impl;

import io.hanui.cms.menu.service.MenuService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

/** 예시 구성(hanui.sample-content=true — 개발·시험·시연)에서 메뉴가 처음 상태면 mock과 같은 시작 메뉴를 넣는다 — 게시판·페이지를 만든 뒤에 */
@Component
@Order(100)
public class MenuBootstrap implements ApplicationRunner {

    private final MenuService menuService;
    private final boolean devData;

    public MenuBootstrap(MenuService menuService, @Value("${hanui.sample-content:false}") boolean devData) {
        this.menuService = menuService;
        this.devData = devData;
    }

    @Override
    public void run(ApplicationArguments args) {
        try {
            menuService.bootstrapIfEmpty(devData);
        } catch (RuntimeException e) {
            org.slf4j.LoggerFactory.getLogger(MenuBootstrap.class).warn("개발용 시작 메뉴를 넣지 못했습니다.", e);
        }
    }
}
