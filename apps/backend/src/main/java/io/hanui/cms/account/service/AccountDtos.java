package io.hanui.cms.account.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.OffsetDateTime;

/** 계약 스키마 (AdminUser·LoginResponse·AdminAccount·AccountIssueResult·입력) */
public final class AccountDtos {

    private AccountDtos() {}

    /**
     * 현재 사용자 (계약 AdminUser) — mustChangePassword(임시 비밀번호·주기 강제)·passwordChangeRecommended(주기 안내)는 true일 때만,
     * previousLogin은 직전 접속이 있을 때만. sessionTimeoutSeconds는 아무 요청이 없을 때 로그인이 유지되는 시간(화면의 만료 전 안내·연장, 계약 1.2.0).
     */
    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record AdminUser(long id, String username, String name, String role, Boolean mustChangePassword,
                            Boolean passwordChangeRecommended, PreviousLogin previousLogin, Long sessionTimeoutSeconds) {}

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record PreviousLogin(OffsetDateTime at, String ip) {}

    /** 로그인 응답 (계약 LoginResponse) — 실제 백엔드는 token을 주지 않는다(세션 쿠키) */
    public record LoginResponse(AdminUser user) {}

    /** 계정 (계약 AdminAccount) */
    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record AdminAccount(long id, String username, String name, String role, boolean active, boolean mustChangePassword,
                               OffsetDateTime lastLoginAt, OffsetDateTime createdAt, int version) {
        public static AdminAccount of(AdminUserVO u) {
            return new AdminAccount(u.getId(), u.getUsername(), u.getName(), u.getRole(), u.isActive(), u.isMustChangePassword(),
                u.getLastLoginAt(), u.getCreatedAt(), u.getVersion());
        }
    }

    /** 계정 발급·초기화 결과 — 임시 비밀번호는 이 응답에서만 */
    public record AccountIssueResult(AdminAccount account, String temporaryPassword) {}

    public record LoginRequest(String username, String password) {}
    public record PasswordChangeInput(String currentPassword, String newPassword) {}
    public record AccountCreateInput(String username, String name, String role) {}
    public record AccountUpdateInput(String name, String role, Boolean active, Integer version) {}
    public record VersionInput(Integer version) {}
}
