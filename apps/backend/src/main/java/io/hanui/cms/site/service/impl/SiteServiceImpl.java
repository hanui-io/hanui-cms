package io.hanui.cms.site.service.impl;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.site.service.AdminSiteSettings;
import io.hanui.cms.site.service.PasswordPolicy;
import io.hanui.cms.site.service.SettingsPolicy;
import io.hanui.cms.site.service.PublicSite;
import io.hanui.cms.site.service.SiteService;
import io.hanui.cms.site.service.SiteSettingsVO;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.stereotype.Service;

@Service("siteService")
public class SiteServiceImpl extends EgovAbstractServiceImpl implements SiteService {

    private final SiteDAO siteDAO;
    private final ObjectMapper json;
    private final io.hanui.cms.file.service.FileLookup files;
    private final io.hanui.cms.audit.service.AuditService auditService;
    private final org.springframework.transaction.support.TransactionTemplate tx;
    private final io.hanui.cms.sitecss.service.SiteCssService siteCss;

    public SiteServiceImpl(SiteDAO siteDAO, ObjectMapper json, io.hanui.cms.file.service.FileLookup files,
                           io.hanui.cms.audit.service.AuditService auditService,
                           org.springframework.transaction.PlatformTransactionManager transactionManager,
                           io.hanui.cms.sitecss.service.SiteCssService siteCss) {
        this.siteCss = siteCss;
        this.siteDAO = siteDAO;
        this.json = json;
        this.files = files;
        this.auditService = auditService;
        this.tx = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
    }

    @Override
    public PublicSite getPublicSite() {
        SiteSettingsVO s = siteDAO.selectSiteSettings();
        List<PublicSite.Contact> contacts = new ArrayList<>();
        contacts.add(new PublicSite.Contact("대표전화 " + s.getPhone(), blank(s.getHours()) ? null : "(" + s.getHours() + ")"));
        if (!blank(s.getFax())) contacts.add(new PublicSite.Contact("팩스 " + s.getFax(), null));
        List<PublicSite.Sns> sns = readSns(s.getSnsJson()).stream()
            .map(item -> new PublicSite.Sns(SettingsPolicy.SNS_KINDS.getOrDefault(item.get("kind"), item.get("kind")), item.get("url"), item.get("kind")))
            .toList();
        return new PublicSite(
            s.getName(),
            blank(s.getLogoFileId()) ? null : "/files/" + s.getLogoFileId(),
            s.getAddress(),
            contacts,
            s.getCopyright(),
            blank(s.getIdentifier()) ? null : s.getIdentifier(),
            sns,
            siteCss.publicUrl());
    }

    @Override
    public PasswordPolicy getPasswordPolicy() {
        PasswordPolicy policy = siteDAO.selectPasswordPolicy();
        return policy == null ? new PasswordPolicy() : policy;
    }

    @Override
    public String getContentStyle() {
        return siteDAO.selectContentStyle();
    }

    // ---------------------------------------------------------------- 관리자 사이트 설정

    private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};
    /** 바뀐 칸 이름 (변경 기록 detail) */
    private static final Map<String, String> FIELD_LABELS = new java.util.LinkedHashMap<>();

    static {
        FIELD_LABELS.put("name", "기관명");
        FIELD_LABELS.put("logo", "로고");
        FIELD_LABELS.put("address", "주소");
        FIELD_LABELS.put("phone", "대표전화");
        FIELD_LABELS.put("hours", "운영시간");
        FIELD_LABELS.put("fax", "팩스");
        FIELD_LABELS.put("copyright", "저작권 문구");
        FIELD_LABELS.put("identifier", "기관 식별 문구");
        FIELD_LABELS.put("sns", "SNS");
        FIELD_LABELS.put("contentStyle", "본문 style 정책");
        FIELD_LABELS.put("imageImportDomains", "가져올 도메인");
        FIELD_LABELS.put("passwordMaxAgeDays", "비밀번호 변경 주기");
        FIELD_LABELS.put("passwordExpiryAction", "주기 지난 뒤 동작");
    }

    @Override
    public AdminSiteSettings getAdminSettings() {
        return toAdmin(siteDAO.selectAdminSettings());
    }

    private AdminSiteSettings toAdmin(SiteSettingsVO s) {
        io.hanui.cms.file.service.Attachment logo = blank(s.getLogoFileId()) ? null
            : files.describe(List.of(s.getLogoFileId())).stream().findFirst().orElse(null);
        List<SettingsPolicy.Sns> sns = readSns(s.getSnsJson()).stream().map(m -> new SettingsPolicy.Sns(m.get("kind"), m.get("url"))).toList();
        return new AdminSiteSettings(s.getName(), logo, s.getAddress(), s.getPhone(), s.getHours(), s.getFax(), s.getCopyright(), s.getIdentifier(),
            sns, s.getContentStyle(), readList(s.getImportDomainsJson()), s.getPasswordMaxAgeDays(), s.getPasswordExpiryAction(),
            s.getVersion(), s.getUpdatedAt(), s.getUpdatedBy());
    }

    @Override
    public AdminSiteSettings saveSettings(io.hanui.cms.account.service.AdminUserVO me, com.fasterxml.jackson.databind.JsonNode body) {
        SiteSettingsVO current = siteDAO.selectAdminSettings();
        com.fasterxml.jackson.databind.JsonNode b = body == null ? com.fasterxml.jackson.databind.node.MissingNode.getInstance() : body;
        Integer version = intOrNull(b.path("version"));
        if (version == null) throw io.hanui.cms.common.ApiException.invalid(Map.of("version", "버전이 없습니다. 새로고침한 뒤 다시 하세요."));
        if (version != current.getVersion()) throw conflict();
        // 정리 (mock과 같음): 글자는 앞뒤 공백, 도메인은 소문자·빈 값 제외, 비밀번호 칸은 빼면 지금 값 유지
        List<SettingsPolicy.Sns> sns = new ArrayList<>();
        if (b.path("sns").isArray()) for (var item : b.path("sns")) sns.add(new SettingsPolicy.Sns(text(item.path("kind")), io.hanui.cms.common.Texts.trim(text(item.path("url")))));
        List<String> domains = new ArrayList<>();
        if (b.path("imageImportDomains").isArray()) {
            for (var d : b.path("imageImportDomains")) {
                String v = io.hanui.cms.common.Texts.trim(text(d)).toLowerCase(java.util.Locale.ROOT);
                if (!v.isEmpty()) domains.add(v);
            }
        }
        var daysNode = b.path("passwordMaxAgeDays");
        Double days = daysNode.isMissingNode() ? null : daysNode.isNumber() ? daysNode.asDouble() : Double.NaN;
        var actionNode = b.path("passwordExpiryAction");
        boolean actionGiven = !actionNode.isMissingNode();
        String action = actionGiven ? (actionNode.isTextual() ? actionNode.asText() : "") : current.getPasswordExpiryAction();
        SettingsPolicy.Input in = new SettingsPolicy.Input(trim(b, "name"), trim(b, "address"), trim(b, "phone"), trim(b, "hours"), trim(b, "fax"),
            trim(b, "copyright"), trim(b, "identifier"), sns, b.path("contentStyle").isTextual() ? b.path("contentStyle").asText() : "", domains,
            days, action, actionGiven);
        Map<String, String> errors = new java.util.LinkedHashMap<>(SettingsPolicy.validate(in));
        // 로고: 올린 이미지 파일만 (없는 id면 다시 올리라고)
        String logoId = b.path("logo").isObject() ? text(b.path("logo").path("id")) : "";
        if (!logoId.isEmpty()) {
            List<io.hanui.cms.file.service.Attachment> found = files.describe(List.of(logoId));
            if (found.isEmpty()) errors.put("logo", "로고 파일을 다시 올리세요.");
            else if (!found.get(0).mimeType().startsWith("image/")) errors.put("logo", "로고는 이미지 파일만 쓸 수 있습니다.");
        }
        if (!errors.isEmpty()) throw io.hanui.cms.common.ApiException.invalid(errors);

        SiteSettingsVO next = new SiteSettingsVO();
        next.setName(in.name());
        next.setLogoFileId(logoId.isEmpty() ? null : logoId);
        next.setAddress(in.address());
        next.setPhone(in.phone());
        next.setHours(in.hours());
        next.setFax(in.fax());
        next.setCopyright(in.copyright());
        next.setIdentifier(in.identifier());
        next.setSnsJson(write(sns));
        next.setContentStyle(in.contentStyle());
        next.setImportDomainsJson(write(domains));
        next.setPasswordMaxAgeDays(days == null ? current.getPasswordMaxAgeDays() : days.intValue());
        next.setPasswordExpiryAction(action);
        next.setVersion(current.getVersion());
        next.setUpdatedBy(me.getName());
        String detail = changes(current, next);
        return tx.execute(st -> {
            if (siteDAO.updateSettings(next) == 0) throw conflict();
            auditService.success(io.hanui.cms.audit.service.AuditAction.SETTINGS_SAVE,
                new io.hanui.cms.audit.service.AuditDtos.Target("settings", null, "사이트 설정"), detail);
            return toAdmin(siteDAO.selectAdminSettings());
        });
    }

    /** 바뀐 칸 이름 목록 (값은 남기지 않는다 — 연락처 등) */
    private String changes(SiteSettingsVO a, SiteSettingsVO b) {
        List<String> changed = new ArrayList<>();
        Map<String, Boolean> diff = new java.util.LinkedHashMap<>();
        diff.put("name", !java.util.Objects.equals(a.getName(), b.getName()));
        diff.put("logo", !java.util.Objects.equals(a.getLogoFileId(), b.getLogoFileId()));
        diff.put("address", !java.util.Objects.equals(a.getAddress(), b.getAddress()));
        diff.put("phone", !java.util.Objects.equals(a.getPhone(), b.getPhone()));
        diff.put("hours", !java.util.Objects.equals(a.getHours(), b.getHours()));
        diff.put("fax", !java.util.Objects.equals(a.getFax(), b.getFax()));
        diff.put("copyright", !java.util.Objects.equals(a.getCopyright(), b.getCopyright()));
        diff.put("identifier", !java.util.Objects.equals(a.getIdentifier(), b.getIdentifier()));
        diff.put("sns", !readSns(a.getSnsJson()).equals(readSns(b.getSnsJson())));
        diff.put("contentStyle", !java.util.Objects.equals(a.getContentStyle(), b.getContentStyle()));
        diff.put("imageImportDomains", !readList(a.getImportDomainsJson()).equals(readList(b.getImportDomainsJson())));
        diff.put("passwordMaxAgeDays", a.getPasswordMaxAgeDays() != b.getPasswordMaxAgeDays());
        diff.put("passwordExpiryAction", !java.util.Objects.equals(a.getPasswordExpiryAction(), b.getPasswordExpiryAction()));
        diff.forEach((k, v) -> { if (v) changed.add(FIELD_LABELS.get(k)); });
        return changed.isEmpty() ? "바뀐 내용 없음" : "바뀐 칸: " + String.join(", ", changed);
    }

    private static io.hanui.cms.common.ApiException conflict() {
        return io.hanui.cms.common.ApiException.conflict("version-conflict", "다른 관리자가 먼저 설정을 저장했습니다. 최신 설정을 불러온 뒤 다시 바꾸세요.");
    }

    private static String trim(com.fasterxml.jackson.databind.JsonNode b, String key) {
        return io.hanui.cms.common.Texts.trim(text(b.path(key)));
    }

    /** 글자·숫자·참거짓은 글자로, 그 밖(없음·null·객체·배열)은 빈 글자 */
    private static String text(com.fasterxml.jackson.databind.JsonNode n) {
        return n.isTextual() || n.isNumber() || n.isBoolean() ? n.asText() : "";
    }

    /** version: 정수 또는 정수 글자 (다른 저장 요청과 같음) */
    private static Integer intOrNull(com.fasterxml.jackson.databind.JsonNode n) {
        if (n.isIntegralNumber() && n.canConvertToInt()) return n.asInt();
        if (n.isTextual()) {
            try {
                return Integer.valueOf(n.asText().trim());
            } catch (NumberFormatException e) {
                return null;
            }
        }
        return null;
    }

    private List<String> readList(String raw) {
        try {
            return raw == null ? List.of() : json.readValue(raw, STRING_LIST);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            return List.of();
        }
    }

    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static final TypeReference<List<Map<String, String>>> SNS_TYPE = new TypeReference<>() {};

    private List<Map<String, String>> readSns(String raw) {
        try {
            return json.readValue(raw == null ? "[]" : raw, SNS_TYPE);
        } catch (Exception e) {
            egovLogger.warn("사이트 설정 SNS 값을 읽지 못했습니다", e);
            return List.of();
        }
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }
}
