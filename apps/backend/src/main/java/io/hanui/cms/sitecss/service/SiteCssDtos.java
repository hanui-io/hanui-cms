package io.hanui.cms.sitecss.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/** 계약 스키마 (SiteCssInput·AdminSiteCss·SiteCssHistoryItem) */
public final class SiteCssDtos {

    private SiteCssDtos() {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Source(String name, String css) {}

    /** 저장하는 원본 — textBase는 없으면 빠진다 */
    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    @JsonIgnoreProperties(ignoreUnknown = true)
    public record Input(List<Source> sources, double remBase, Double textBase, String wrapper, Map<String, String> assets) {}

    public record HistoryItem(int version, List<String> sources, int rules, OffsetDateTime updatedAt, String updatedBy) {}

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record AdminSiteCss(String url, List<String> sources, List<Source> files, Map<String, String> assets, double remBase, Double textBase,
                               String wrapper, int rules, List<String> missingImages, List<String> removed, List<String> classes, int version,
                               OffsetDateTime updatedAt, String updatedBy, List<HistoryItem> history) {}
}
