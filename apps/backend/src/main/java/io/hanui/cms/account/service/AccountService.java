package io.hanui.cms.account.service;

import io.hanui.cms.account.service.AccountDtos.AccountCreateInput;
import io.hanui.cms.account.service.AccountDtos.AccountIssueResult;
import io.hanui.cms.account.service.AccountDtos.AccountUpdateInput;
import io.hanui.cms.account.service.AccountDtos.AdminAccount;
import java.util.List;

/** 로그인·계정 (계약 M01 로그인·M11 계정 관리·M13 내 계정) */
public interface AccountService {

    /** 로그인 결과 — 성공이면 user, 아니면 오류(ApiException) */
    AdminUserVO login(String username, String password, String clientIp);

    AdminUserVO findById(long id);

    /** 화면에 보낼 현재 사용자 — 비밀번호 주기(안내·강제)·직전 접속을 계산해 담는다 */
    AccountDtos.AdminUser view(AdminUserVO user);

    /** 비밀번호를 바꾸기 전에는 다른 기능을 막아야 하는지 (임시 비밀번호 또는 주기 강제) */
    boolean requiresPasswordChange(AdminUserVO user);

    /** 내 비밀번호 변경 — 성공하면 바뀐 계정(세션 버전이 올라감) */
    AdminUserVO changePassword(long userId, String currentPassword, String newPassword);

    List<AdminAccount> listAccounts();

    AdminAccount getAccount(long id);

    AccountIssueResult createAccount(AccountCreateInput input);

    AdminAccount updateAccount(long actorId, long id, AccountUpdateInput input);

    AccountIssueResult resetPassword(long actorId, long id, Integer version);

    /** 계정이 하나도 없으면 첫 관리자를 만든다 (설치) */
    void bootstrapIfEmpty(boolean devAccounts);
}
