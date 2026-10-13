package io.hanui.cms.account.service;

import java.time.OffsetDateTime;

/** login_attempts 한 행 */
public class LoginAttemptVO {

    private String username;
    private int failCount;
    private OffsetDateTime lockedUntil;

    public LoginAttemptVO() {}

    public LoginAttemptVO(String username, int failCount, OffsetDateTime lockedUntil) {
        this.username = username;
        this.failCount = failCount;
        this.lockedUntil = lockedUntil;
    }

    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }
    public int getFailCount() { return failCount; }
    public void setFailCount(int failCount) { this.failCount = failCount; }
    public OffsetDateTime getLockedUntil() { return lockedUntil; }
    public void setLockedUntil(OffsetDateTime lockedUntil) { this.lockedUntil = lockedUntil; }
}
