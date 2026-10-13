package io.hanui.cms.account.service;

import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 계정·비밀번호 규칙 — packages/api/src/account-policy.ts와 같아야 한다(AccountPolicyTest가 같은 예로 확인).
 * 비밀번호: 영문·숫자·특수문자 중 2종류 이상 10자 이상, 또는 3종류 이상 8자 이상. 아이디·현재 비밀번호와 같으면 안 된다.
 */
public final class AccountPolicy {

    public static final Pattern USERNAME_PATTERN = Pattern.compile("^[a-z][a-z0-9]{3,19}$");
    public static final int ACCOUNT_NAME_MAX = 20;
    public static final int PASSWORD_MAX = 64;
    public static final int BCRYPT_MAX_BYTES = 72;
    public static final String PASSWORD_RULE_TEXT = "영문·숫자·특수문자 중 2종류 이상 10자 이상, 또는 3종류 이상 8자 이상";

    private static final SecureRandom RANDOM = new SecureRandom();

    private AccountPolicy() {}

    private static int kindsOf(String password) {
        int kinds = 0;
        if (password.matches(".*[a-zA-Z].*")) kinds++;
        if (password.matches(".*[0-9].*")) kinds++;
        if (password.matches(".*[^a-zA-Z0-9\\s].*")) kinds++;
        return kinds;
    }

    /** 비밀번호 규칙 위반이면 안내 문구, 괜찮으면 null */
    public static String checkPassword(String password, String username, String current) {
        if (password == null || password.isEmpty()) return "새 비밀번호를 입력하세요.";
        if (password.matches(".*\\s.*")) return "비밀번호에 공백을 쓸 수 없습니다.";
        if (password.length() > PASSWORD_MAX) return "비밀번호는 " + PASSWORD_MAX + "자 이하로 입력하세요.";
        // BCrypt는 72바이트까지만 쓴다 — 한글 등 여러 바이트 글자로 넘으면 저장할 수 없다 (보안 검토 L4)
        if (password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > BCRYPT_MAX_BYTES) return "비밀번호가 너무 깁니다. 영문·숫자·특수문자로 줄여 입력하세요.";
        int kinds = kindsOf(password);
        boolean ok = (kinds >= 2 && password.length() >= 10) || (kinds >= 3 && password.length() >= 8);
        if (!ok) return PASSWORD_RULE_TEXT + "으로 입력하세요.";
        if (username != null && !username.isEmpty() && password.toLowerCase(java.util.Locale.ROOT).contains(username.toLowerCase(java.util.Locale.ROOT))) return "비밀번호에 아이디를 넣을 수 없습니다.";
        if (current != null && password.equals(current)) return "현재 비밀번호와 다른 비밀번호를 입력하세요.";
        return null;
    }

    /** 계정 발급(create)·수정 입력 검증. 오류 키: username·name·role */
    public static Map<String, String> validateAccount(String username, String name, String role, boolean create) {
        Map<String, String> errors = new LinkedHashMap<>();
        if (create) {
            String u = username == null ? "" : username.trim();
            if (u.isEmpty()) errors.put("username", "아이디를 입력하세요.");
            else if (!USERNAME_PATTERN.matcher(u).matches()) errors.put("username", "영문 소문자로 시작하는 영문 소문자·숫자 4~20자로 입력하세요.");
        }
        String n = name == null ? "" : name.trim();
        if (n.isEmpty()) errors.put("name", "이름을 입력하세요.");
        else if (n.length() > ACCOUNT_NAME_MAX) errors.put("name", "이름은 " + ACCOUNT_NAME_MAX + "자 이하로 입력하세요.");
        if (!"admin".equals(role) && !"editor".equals(role)) errors.put("role", "역할을 선택하세요.");
        return errors;
    }

    /** 임시 비밀번호 — 규칙(3종류 8자 이상)을 만족하고 헷갈리는 글자(0·O·l·1)를 뺀다 */
    public static String temporaryPassword() {
        List<Character> chars = new ArrayList<>();
        pick(chars, "abcdefghjkmnpqrstuvwxyz", 4);
        pick(chars, "ABCDEFGHJKLMNPQRSTUVWXYZ", 3);
        pick(chars, "23456789", 3);
        pick(chars, "!@#$%", 2);
        Collections.shuffle(chars, RANDOM);
        StringBuilder sb = new StringBuilder();
        chars.forEach(sb::append);
        return sb.toString();
    }

    private static void pick(List<Character> out, String pool, int n) {
        for (int i = 0; i < n; i++) out.add(pool.charAt(RANDOM.nextInt(pool.length())));
    }
}
