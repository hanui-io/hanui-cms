package io.hanui.cms.site.service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * 사이트 설정 규칙 — packages/api/src/settings-validation.ts와 같은 규칙·문구 (SettingsPolicyTest가 fixtures/settings-validation.json으로 비교).
 * 오류 키: 칸 이름, SNS는 sns-{i}.
 */
public final class SettingsPolicy {

    /** SNS 종류 → 화면 이름 (settings-validation.ts SNS_KINDS) */
    public static final Map<String, String> SNS_KINDS;

    static {
        Map<String, String> k = new LinkedHashMap<>();
        k.put("instagram", "인스타그램");
        k.put("youtube", "유튜브");
        k.put("sns-x", "엑스(X)");
        k.put("facebook", "페이스북");
        k.put("blog", "블로그");
        SNS_KINDS = java.util.Collections.unmodifiableMap(k);
    }

    public static final int SNS_MAX = 5;
    public static final int IMPORT_DOMAINS_MAX = 10;
    public static final int SNS_URL_MAX = 2048;
    private static final Pattern DOMAIN = Pattern.compile(
        "^(?=.{1,253}$)(?:(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}|\\d{1,3}(?:\\.\\d{1,3}){3})$");
    private static final Pattern PHONE = Pattern.compile("^[0-9][0-9-]{6,18}[0-9]$");
    private static final Pattern HTTPS_URL = Pattern.compile("^https://[^" + io.hanui.cms.common.Texts.JS_SPACE_CHARS + "]+$", Pattern.CASE_INSENSITIVE);

    public record Sns(String kind, String url) {}

    /** 정리된 입력 (앞뒤 공백 뺀 글자, 도메인 소문자). passwordMaxAgeDays: null이면 요청에 없음, NaN이면 숫자가 아님 */
    public record Input(String name, String address, String phone, String hours, String fax, String copyright, String identifier,
                        List<Sns> sns, String contentStyle, List<String> imageImportDomains, Double passwordMaxAgeDays,
                        String passwordExpiryAction, boolean passwordExpiryActionGiven) {}

    private SettingsPolicy() {}

    public static Map<String, String> validate(Input in) {
        Map<String, String> errors = new LinkedHashMap<>();
        // 규칙 함수 자체도 앞뒤 공백을 빼고 본다 (settings-validation.ts와 같게 — 서버는 저장 전에 이미 정리)
        in = new Input(t(in.name()), t(in.address()), t(in.phone()), t(in.hours()), t(in.fax()), t(in.copyright()), t(in.identifier()),
            in.sns(), in.contentStyle(), in.imageImportDomains(), in.passwordMaxAgeDays(), in.passwordExpiryAction(), in.passwordExpiryActionGiven());
        required(errors, "name", in.name(), "기관명을 입력하세요.");
        required(errors, "address", in.address(), "주소를 입력하세요.");
        required(errors, "phone", in.phone(), "대표전화를 입력하세요.");
        required(errors, "copyright", in.copyright(), "저작권 문구를 입력하세요.");
        limit(errors, "name", in.name(), 40);
        limit(errors, "address", in.address(), 100);
        limit(errors, "hours", in.hours(), 40);
        limit(errors, "copyright", in.copyright(), 100);
        limit(errors, "identifier", in.identifier(), 80);
        if (!in.phone().isEmpty() && !PHONE.matcher(in.phone()).matches()) errors.put("phone", "숫자와 하이픈(-)으로 입력하세요. 예: 000-0000-0000");
        if (!in.fax().isEmpty() && !PHONE.matcher(in.fax()).matches()) errors.put("fax", "숫자와 하이픈(-)으로 입력하세요. 예: 000-0000-0000");
        if (!"limited".equals(in.contentStyle()) && !"strict".equals(in.contentStyle())) errors.put("contentStyle", "본문 style 정책을 선택하세요.");
        List<String> domains = in.imageImportDomains();
        if (domains.size() > IMPORT_DOMAINS_MAX) {
            errors.put("imageImportDomains", "가져올 도메인은 " + IMPORT_DOMAINS_MAX + "개까지 등록할 수 있습니다.");
        } else {
            for (String d : domains) {
                if (!DOMAIN.matcher(d).matches()) {
                    errors.put("imageImportDomains", "도메인 형식이 아닙니다: " + (d.isEmpty() ? "(빈 값)" : d) + ". 예: seoul.go.kr (https://·경로 없이)");
                    break;
                }
            }
        }
        if (in.sns().size() > SNS_MAX) errors.put("sns", "SNS는 " + SNS_MAX + "개까지 등록할 수 있습니다.");
        for (int i = 0; i < in.sns().size(); i++) {
            Sns s = in.sns().get(i);
            if (!SNS_KINDS.containsKey(s.kind())) errors.put("sns-" + i, "SNS 종류를 선택하세요.");
            else if (io.hanui.cms.common.Texts.trim(s.url()).length() > SNS_URL_MAX) errors.put("sns-" + i, "주소는 " + SNS_URL_MAX + "자 이하로 입력하세요.");
            else if (!HTTPS_URL.matcher(io.hanui.cms.common.Texts.trim(s.url())).matches()) errors.put("sns-" + i, "https://로 시작하는 주소를 입력하세요.");
        }
        Double days = in.passwordMaxAgeDays();
        if (days != null && (days.isNaN() || Math.abs(days % 1) > 0 || days < 0 || days > 365)) {
            errors.put("passwordMaxAgeDays", "0~365일 사이로 입력하세요(0이면 주기 없음).");
        }
        if (in.passwordExpiryActionGiven() && !"notice".equals(in.passwordExpiryAction()) && !"force".equals(in.passwordExpiryAction())) {
            errors.put("passwordExpiryAction", "안내 또는 강제를 선택하세요.");
        }
        return errors;
    }

    private static String t(String v) {
        return io.hanui.cms.common.Texts.trim(v);
    }

    private static void required(Map<String, String> errors, String key, String value, String message) {
        if (value.isEmpty()) errors.put(key, message);
    }

    private static void limit(Map<String, String> errors, String key, String value, int max) {
        if (!errors.containsKey(key) && value.length() > max) errors.put(key, max + "자 이하로 입력하세요.");
    }
}
