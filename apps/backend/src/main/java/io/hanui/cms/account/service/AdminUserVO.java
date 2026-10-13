package io.hanui.cms.account.service;

import java.time.OffsetDateTime;

/** admin_users 한 행 */
public class AdminUserVO {

    private Long id;
    private String username;
    private String name;
    private String role;
    private boolean active = true;
    private boolean mustChangePassword;
    private String passwordHash;
    private int sessionVersion;
    private OffsetDateTime lastLoginAt;
    private OffsetDateTime createdAt;
    private int version;
    private OffsetDateTime passwordChangedAt;
    private OffsetDateTime tempPasswordExpiresAt;
    private OffsetDateTime activityAt;
    private String lastLoginIp;
    private OffsetDateTime prevLoginAt;
    private String prevLoginIp;
    private String sessionEndReason;
    /** 발급 때 임시 비밀번호 사용 기한(시간) — 저장용 */
    private int tempHours;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getUsername() { return username; }
    public void setUsername(String username) { this.username = username; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
    public boolean isMustChangePassword() { return mustChangePassword; }
    public void setMustChangePassword(boolean mustChangePassword) { this.mustChangePassword = mustChangePassword; }
    public String getPasswordHash() { return passwordHash; }
    public void setPasswordHash(String passwordHash) { this.passwordHash = passwordHash; }
    public int getSessionVersion() { return sessionVersion; }
    public void setSessionVersion(int sessionVersion) { this.sessionVersion = sessionVersion; }
    public OffsetDateTime getLastLoginAt() { return lastLoginAt; }
    public void setLastLoginAt(OffsetDateTime lastLoginAt) { this.lastLoginAt = lastLoginAt; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public int getVersion() { return version; }
    public void setVersion(int version) { this.version = version; }
    public OffsetDateTime getPasswordChangedAt() { return passwordChangedAt; }
    public void setPasswordChangedAt(OffsetDateTime passwordChangedAt) { this.passwordChangedAt = passwordChangedAt; }
    public OffsetDateTime getTempPasswordExpiresAt() { return tempPasswordExpiresAt; }
    public void setTempPasswordExpiresAt(OffsetDateTime tempPasswordExpiresAt) { this.tempPasswordExpiresAt = tempPasswordExpiresAt; }
    public OffsetDateTime getActivityAt() { return activityAt; }
    public void setActivityAt(OffsetDateTime activityAt) { this.activityAt = activityAt; }
    public String getLastLoginIp() { return lastLoginIp; }
    public void setLastLoginIp(String lastLoginIp) { this.lastLoginIp = lastLoginIp; }
    public OffsetDateTime getPrevLoginAt() { return prevLoginAt; }
    public void setPrevLoginAt(OffsetDateTime prevLoginAt) { this.prevLoginAt = prevLoginAt; }
    public String getPrevLoginIp() { return prevLoginIp; }
    public void setPrevLoginIp(String prevLoginIp) { this.prevLoginIp = prevLoginIp; }
    public String getSessionEndReason() { return sessionEndReason; }
    public void setSessionEndReason(String sessionEndReason) { this.sessionEndReason = sessionEndReason; }
    public int getTempHours() { return tempHours; }
    public void setTempHours(int tempHours) { this.tempHours = tempHours; }
}
