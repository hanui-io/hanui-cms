package io.hanui.cms.site.service.impl;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.site.service.PasswordPolicy;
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

    /** SNS 종류 → 화면 이름 (packages/api/src/settings-validation.ts SNS_KINDS와 같아야 한다) */
    private static final Map<String, String> SNS_LABELS = Map.of(
        "instagram", "인스타그램",
        "youtube", "유튜브",
        "sns-x", "엑스(X)",
        "facebook", "페이스북",
        "blog", "블로그");

    private final SiteDAO siteDAO;
    private final ObjectMapper json;

    public SiteServiceImpl(SiteDAO siteDAO, ObjectMapper json) {
        this.siteDAO = siteDAO;
        this.json = json;
    }

    @Override
    public PublicSite getPublicSite() {
        SiteSettingsVO s = siteDAO.selectSiteSettings();
        List<PublicSite.Contact> contacts = new ArrayList<>();
        contacts.add(new PublicSite.Contact("대표전화 " + s.getPhone(), blank(s.getHours()) ? null : "(" + s.getHours() + ")"));
        if (!blank(s.getFax())) contacts.add(new PublicSite.Contact("팩스 " + s.getFax(), null));
        List<PublicSite.Sns> sns = readSns(s.getSnsJson()).stream()
            .map(item -> new PublicSite.Sns(SNS_LABELS.getOrDefault(item.get("kind"), item.get("kind")), item.get("url"), item.get("kind")))
            .toList();
        return new PublicSite(
            s.getName(),
            blank(s.getLogoFileId()) ? null : "/files/" + s.getLogoFileId(),
            s.getAddress(),
            contacts,
            s.getCopyright(),
            blank(s.getIdentifier()) ? null : s.getIdentifier(),
            sns,
            null); // 본문 CSS는 다음 단계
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
