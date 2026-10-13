package io.hanui.cms.site.service;

/** 비밀번호 변경 주기 (사이트 설정) — maxAgeDays 0이면 주기 없음, action: notice(안내)·force(바꿀 때까지 다른 기능 막음) */
public class PasswordPolicy {

    private int maxAgeDays = 90;
    private String action = "notice";

    public int getMaxAgeDays() { return maxAgeDays; }
    public void setMaxAgeDays(int maxAgeDays) { this.maxAgeDays = maxAgeDays; }
    public String getAction() { return action; }
    public void setAction(String action) { this.action = action; }

    public boolean force() {
        return "force".equals(action);
    }
}
