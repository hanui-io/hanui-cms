package io.hanui.cms.page.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonInclude;
import io.hanui.cms.file.service.Attachment;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

/** 계약 스키마 (AdminPage·AdminPageSummary·PublicPage·입력) */
public final class PageDtos {

    private PageDtos() {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record AttachmentRef(String id) {}

    public record PageCreateInput(String path, String title, String template) {}

    public record PageSaveInput(String title, String bodyHtml, List<AttachmentRef> attachments, Map<String, Object> fields, Integer version) {}

    public record VersionInput(Integer version) {}

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record AdminPage(long id, String path, String template, @com.fasterxml.jackson.annotation.JsonProperty("protected") boolean isProtected,
                            String title, String bodyHtml, List<Attachment> attachments, Map<String, String> fields, String status,
                            boolean hasUnpublishedChanges, int version, OffsetDateTime updatedAt, String updatedBy, OffsetDateTime publishedAt) {}

    /** menuGroup은 null이어도 칸을 보낸다(계약 "빈 값") */
    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record AdminPageSummary(long id, String path, String title, String template,
                                   @com.fasterxml.jackson.annotation.JsonProperty("protected") boolean isProtected, String status,
                                   boolean hasUnpublishedChanges, int version, OffsetDateTime updatedAt, String updatedBy,
                                   @JsonInclude(JsonInclude.Include.ALWAYS) MenuGroup menuGroup) {}

    public record MenuGroup(String id, String label, int order) {}

    public record Child(String path, String title) {}

    public record PublicPage(String path, String title, String template, String bodyHtml, Map<String, String> fields,
                             List<Attachment> attachments, OffsetDateTime updatedAt, List<Child> children) {}
}
