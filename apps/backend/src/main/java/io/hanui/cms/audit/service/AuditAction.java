package io.hanui.cms.audit.service;

import java.util.Arrays;
import java.util.List;

/**
 * 변경 기록 행동·분류 — packages/api/src/audit-labels.ts(AUDIT_ACTIONS)와 같아야 한다(AuditActionTest가 비교).
 * 화면 이름(label)은 관리자 화면이 audit-labels.ts에서 읽는다.
 */
public enum AuditAction {
    LOGIN("login", "auth"),
    LOGIN_FAILED("login.failed", "auth"),
    LOGIN_LOCKED("login.locked", "auth"),
    LOGIN_INACTIVE("login.inactive", "auth"),
    LOGOUT("logout", "auth"),
    PASSWORD_CHANGE("password.change", "account"),
    ACCOUNT_CREATE("account.create", "account"),
    ACCOUNT_UPDATE("account.update", "account"),
    ACCOUNT_RESET_PASSWORD("account.reset-password", "account"),
    POST_CREATE("post.create", "content"),
    POST_SAVE("post.save", "content"),
    POST_PUBLISH("post.publish", "content"),
    POST_UNPUBLISH("post.unpublish", "content"),
    POST_TRASH("post.trash", "content"),
    POST_RESTORE("post.restore", "content"),
    PAGE_CREATE("page.create", "settings"),
    PAGE_SAVE("page.save", "content"),
    PAGE_PUBLISH("page.publish", "content"),
    PAGE_UNPUBLISH("page.unpublish", "content"),
    PAGE_TRASH("page.trash", "content"),
    PAGE_RESTORE("page.restore", "content"),
    FILE_UPLOAD("file.upload", "content"),
    FILE_IMPORT("file.import", "content"),
    FILE_REPLACE("file.replace", "content"),
    BOARD_CREATE("board.create", "settings"),
    BOARD_UPDATE("board.update", "settings"),
    MENU_SAVE("menu.save", "settings"),
    SETTINGS_SAVE("settings.save", "settings"),
    SITE_CSS_SAVE("site-css.save", "settings"),
    SITE_CSS_RESTORE("site-css.restore", "settings"),
    ACCESS_DENIED("access.denied", "denied");

    public static final List<String> CATEGORIES = List.of("auth", "account", "content", "settings", "denied");

    private final String key;
    private final String category;

    AuditAction(String key, String category) {
        this.key = key;
        this.category = category;
    }

    public String key() {
        return key;
    }

    public String category() {
        return category;
    }

    /** 분류에 속한 행동 키 */
    public static List<String> keysOf(String category) {
        return Arrays.stream(values()).filter(a -> a.category.equals(category)).map(AuditAction::key).toList();
    }
}
