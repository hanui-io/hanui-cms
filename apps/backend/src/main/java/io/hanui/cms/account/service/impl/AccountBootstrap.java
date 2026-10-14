package io.hanui.cms.account.service.impl;

import io.hanui.cms.account.service.AccountService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** 켤 때 계정이 하나도 없으면 첫 관리자를 만든다 (개발은 hanui.dev-accounts=true로 시험 계정) */
@Component
@org.springframework.core.annotation.Order(1)
public class AccountBootstrap implements ApplicationRunner {

    private final AccountService accountService;
    private final boolean devAccounts;

    public AccountBootstrap(AccountService accountService, @Value("${hanui.dev-accounts:false}") boolean devAccounts) {
        this.accountService = accountService;
        this.devAccounts = devAccounts;
    }

    @Override
    public void run(ApplicationArguments args) {
        accountService.bootstrapIfEmpty(devAccounts);
    }
}
