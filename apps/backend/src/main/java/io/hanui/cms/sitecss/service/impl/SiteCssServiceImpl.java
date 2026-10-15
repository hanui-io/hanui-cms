package io.hanui.cms.sitecss.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.audit.service.AuditAction;
import io.hanui.cms.audit.service.AuditDtos.Target;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.common.ApiException;
import io.hanui.cms.file.service.Attachment;
import io.hanui.cms.file.service.FileLookup;
import io.hanui.cms.rules.ContentRules;
import io.hanui.cms.sitecss.service.SiteCssDtos.AdminSiteCss;
import io.hanui.cms.sitecss.service.SiteCssDtos.HistoryItem;
import io.hanui.cms.sitecss.service.SiteCssDtos.Input;
import io.hanui.cms.sitecss.service.SiteCssDtos.Source;
import io.hanui.cms.sitecss.service.SiteCssPolicy;
import io.hanui.cms.sitecss.service.SiteCssService;
import io.hanui.cms.sitecss.service.SiteCssVO;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 본문 CSS — 올린 원본을 Node 도우미(site-css.ts, 화면 미리 결과와 같은 규칙)로 본문 범위 CSS로 바꿔 새 버전으로 저장한다.
 * 이미지 짝은 CSS가 실제로 쓰는 이름 + 올린 이미지 파일만 남긴다(다른 파일을 이 경로로 공개하지 못하게 — mock과 같음).
 * 공개 주소는 저장한 변환 결과를 그대로 내보낸다. 저장·되돌리기는 version 확인 + 변경 기록을 한 트랜잭션으로.
 */
@Service("siteCssService")
public class SiteCssServiceImpl extends EgovAbstractServiceImpl implements SiteCssService {

    private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};

    private final SiteCssDAO dao;
    private final ContentRules rules;
    private final FileLookup files;
    private final AuditService auditService;
    private final ObjectMapper json;
    private final TransactionTemplate tx;
    /** 공개 CSS 캐시 — 버전별 내용은 바뀌지 않는다(새로 올리면 버전이 바뀜) */
    private volatile PublicCss cached = new PublicCss(-1, "");

    public SiteCssServiceImpl(SiteCssDAO dao, ContentRules rules, FileLookup files, AuditService auditService, ObjectMapper json,
                              PlatformTransactionManager transactionManager) {
        this.dao = dao;
        this.rules = rules;
        this.files = files;
        this.auditService = auditService;
        this.json = json;
        this.tx = new TransactionTemplate(transactionManager);
    }

    @Override
    public AdminSiteCss get() {
        return toAdmin(current());
    }

    /** 지금 버전 행 — 없으면(설치 오류) 빈 v1처럼 다룬다 */
    private SiteCssVO current() {
        SiteCssVO c = dao.selectCurrent();
        if (c != null) return c;
        SiteCssVO empty = new SiteCssVO();
        empty.setVersion(1);
        empty.setInputJson("{\"sources\":[],\"remBase\":16,\"wrapper\":\"\",\"assets\":{}}");
        empty.setCss("");
        empty.setMissingImagesJson("[]");
        empty.setRemovedJson("[]");
        empty.setClassesJson("[]");
        empty.setUpdatedBy("설치");
        return empty;
    }

    @Override
    public AdminSiteCss save(AdminUserVO me, JsonNode raw) {
        JsonNode body = raw == null ? com.fasterxml.jackson.databind.node.MissingNode.getInstance() : raw;
        SiteCssVO current = current();
        checkVersion(current, body.path("version"));
        SiteCssPolicy.Checked in = SiteCssPolicy.check(body);
        SiteCssVO next = convert(in.sources(), in.remBase(), in.textBase(), in.wrapper(), in.requestedAssets(), current.getVersion() + 1, me);
        String detail = in.sources().isEmpty() ? "본문 CSS 비움"
            : "파일 " + String.join(", ", in.sources().stream().map(Source::name).toList()) + " · 규칙 " + next.getRules() + "개";
        return store(next, AuditAction.SITE_CSS_SAVE, "본문 CSS v" + next.getVersion(), detail);
    }

    @Override
    public AdminSiteCss restore(AdminUserVO me, JsonNode raw) {
        JsonNode body = raw == null ? com.fasterxml.jackson.databind.node.MissingNode.getInstance() : raw;
        SiteCssVO current = current();
        checkVersion(current, body.path("version"));
        Integer target = intOrNull(body.path("target"));
        boolean inHistory = target != null && dao.selectHistory().stream().anyMatch(h -> h.getVersion() == target);
        if (!inHistory) throw ApiException.notFound("되돌릴 버전을 찾을 수 없습니다.");
        Input old = readInput(dao.selectVersion(target).getInputJson());
        SiteCssVO next = convert(old.sources(), old.remBase(), old.textBase(), old.wrapper(), old.assets(), current.getVersion() + 1, me);
        return store(next, AuditAction.SITE_CSS_RESTORE, "본문 CSS v" + next.getVersion() + " (되돌림)", "v" + target + "의 내용으로");
    }

    private AdminSiteCss store(SiteCssVO next, AuditAction action, String label, String detail) {
        return tx.execute(s -> {
            if (dao.insertVersion(next) == 0) throw conflict();
            int pruned = dao.deleteOld(next.getVersion() - SiteCssPolicy.HISTORY_MAX);
            if (pruned > 0) egovLogger.debug("지난 본문 CSS 버전 {}개를 정리했습니다", pruned);
            auditService.success(action, new Target("site-css", null, label), detail);
            return toAdmin(current());
        });
    }

    /** 변환(도우미 — 트랜잭션 밖) → 저장할 행. 이미지 짝은 있는 이미지 파일만 넘기고, CSS가 쓰는 이름만 남긴다 */
    private SiteCssVO convert(List<Source> sources, double remBase, Double textBase, String wrapper, Map<String, String> requested, int version,
                              AdminUserVO me) {
        Map<String, Attachment> images = new HashMap<>();
        for (Attachment a : files.describe(new ArrayList<>(requested.values()))) if (a.mimeType().startsWith("image/")) images.put(a.id(), a);
        Map<String, String> urls = new LinkedHashMap<>();
        requested.forEach((name, id) -> { if (images.containsKey(id)) urls.put(name, "/files/" + id); });
        List<Map<String, String>> src = sources.stream().map(f -> Map.of("name", f.name(), "css", f.css())).toList();
        ContentRules.SiteCssResult r = rules.siteCss(src, remBase, textBase, wrapper, urls);
        // 변환하면 늘 수 있다(선택자 목록마다 본문 범위를 붙임) — 저장·공개하는 결과도 상한
        if (r.css().length() > SiteCssPolicy.MAX_OUTPUT_CHARS) {
            throw new ApiException(org.springframework.http.HttpStatus.BAD_REQUEST, "변환한 CSS가 너무 큽니다(3MB까지). 본문에 쓰는 CSS만 올리세요.");
        }
        Map<String, String> kept = new LinkedHashMap<>();
        requested.forEach((name, id) -> { if (images.containsKey(id) && r.images().contains(name)) kept.put(name, id); });
        SiteCssVO row = new SiteCssVO();
        row.setVersion(version);
        row.setInputJson(write(new Input(sources, remBase, textBase, wrapper, kept)));
        row.setCss(r.css());
        row.setRules(r.rules());
        row.setMissingImagesJson(write(r.missingImages()));
        row.setRemovedJson(write(r.removed()));
        row.setClassesJson(write(r.classes()));
        row.setAssetIdsJson(write(new ArrayList<>(new java.util.LinkedHashSet<>(kept.values()))));
        row.setSourceNamesJson(write(sources.stream().map(Source::name).toList()));
        row.setSourceCount(sources.size());
        row.setUpdatedBy(me.getName());
        return row;
    }

    private AdminSiteCss toAdmin(SiteCssVO c) {
        Input in = readInput(c.getInputJson());
        List<HistoryItem> history = dao.selectHistory().stream()
            .map(h -> new HistoryItem(h.getVersion(), list(h.getSourceNamesJson()), h.getRules(), h.getUpdatedAt(), h.getUpdatedBy()))
            .toList();
        return new AdminSiteCss(in.sources().isEmpty() ? null : url(c.getVersion()), in.sources().stream().map(Source::name).toList(), in.sources(),
            in.assets(), in.remBase(), in.textBase(), in.wrapper(), c.getRules(), list(c.getMissingImagesJson()), list(c.getRemovedJson()),
            list(c.getClassesJson()), c.getVersion(), c.getUpdatedAt(), c.getUpdatedBy(), history);
    }

    @Override
    public PublicCss publicCss() {
        SiteCssVO head = dao.selectPublicHead();
        if (head == null) return new PublicCss(0, "");
        PublicCss c = cached;
        if (c.version() == head.getVersion()) return c;
        String css = head.getSourceCount() == 0 ? "" : dao.selectCss(head.getVersion());
        PublicCss fresh = new PublicCss(head.getVersion(), css == null ? "" : css);
        cached = fresh;
        return fresh;
    }

    @Override
    public String publicUrl() {
        SiteCssVO p = dao.selectPublicHead();
        return p == null || p.getSourceCount() == 0 ? null : url(p.getVersion());
    }

    private static String url(int version) {
        return "/api/public/site-css?v=" + version;
    }

    private static void checkVersion(SiteCssVO current, JsonNode v) {
        Integer version = intOrNull(v);
        if (version == null) throw ApiException.invalid(Map.of("version", "버전이 없습니다. 새로고침한 뒤 다시 하세요."));
        if (version != current.getVersion()) throw conflict();
    }

    private static ApiException conflict() {
        return ApiException.conflict("version-conflict", "다른 관리자가 먼저 본문 CSS를 바꿨습니다. 새로고침한 뒤 다시 올리세요.");
    }

    private static Integer intOrNull(JsonNode n) {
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

    private Input readInput(String raw) {
        try {
            Input in = json.readValue(raw, Input.class);
            return new Input(in.sources() == null ? List.of() : in.sources(), in.remBase(), in.textBase(), in.wrapper() == null ? "" : in.wrapper(),
                in.assets() == null ? Map.of() : in.assets());
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("본문 CSS 원본을 읽지 못했습니다", e);
        }
    }

    private List<String> list(String raw) {
        try {
            return raw == null ? List.of() : json.readValue(raw, STRING_LIST);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
