package io.hanui.cms.account.web;

import io.hanui.cms.account.service.AccountDtos.AccountCreateInput;
import io.hanui.cms.account.service.AccountDtos.AccountIssueResult;
import io.hanui.cms.account.service.AccountDtos.AccountUpdateInput;
import io.hanui.cms.account.service.AccountDtos.AdminAccount;
import io.hanui.cms.account.service.AccountDtos.VersionInput;
import io.hanui.cms.account.service.AccountService;
import io.hanui.cms.account.service.AdminUserVO;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** 계정 관리 (기관 관리자) — 계약 /api/admin/users* */
@RestController
public class UserAdminController {

    private final AccountService accountService;

    public UserAdminController(AccountService accountService) {
        this.accountService = accountService;
    }

    @GetMapping("/api/admin/users")
    public List<AdminAccount> list() {
        return accountService.listAccounts();
    }

    @PostMapping("/api/admin/users")
    @ResponseStatus(HttpStatus.CREATED)
    public AccountIssueResult create(@RequestBody AccountCreateInput body) {
        return accountService.createAccount(body);
    }

    @GetMapping("/api/admin/users/{id}")
    public AdminAccount get(@PathVariable long id) {
        return accountService.getAccount(id);
    }

    @PutMapping("/api/admin/users/{id}")
    public AdminAccount update(@AuthenticationPrincipal AdminUserVO me, @PathVariable long id, @RequestBody AccountUpdateInput body) {
        return accountService.updateAccount(me.getId(), id, body);
    }

    @PostMapping("/api/admin/users/{id}/reset-password")
    public AccountIssueResult resetPassword(@AuthenticationPrincipal AdminUserVO me, @PathVariable long id, @RequestBody(required = false) VersionInput body) {
        return accountService.resetPassword(me.getId(), id, body == null ? null : body.version());
    }
}
