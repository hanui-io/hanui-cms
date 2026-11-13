package io.hanui.cms.post.service;

import com.fasterxml.jackson.annotation.JsonInclude;
import java.time.OffsetDateTime;
import io.hanui.cms.file.service.Attachment;
import java.util.List;

/** 계약 스키마 (AdminPost·AdminPostSummary·AdminRecentPost·PublicPostSummary·PublicPostDetail·입력) */
public final class PostDtos {

    private PostDtos() {}

    /** 요청의 첨부 — id만 읽는다 (계약 AttachmentRef, 나머지 칸 무시) */
    @com.fasterxml.jackson.annotation.JsonIgnoreProperties(ignoreUnknown = true)
    public record AttachmentRef(String id) {}

    /** 작성(boardKey 필요)·저장(version 필요) 입력 */
    public record PostInput(String boardKey, String title, String category, Boolean pinned, String bodyHtml,
                            List<AttachmentRef> attachments, Integer version) {}

    public record VersionInput(Integer version) {}

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record AdminPost(long id, String boardKey, String title, String category, boolean pinned, String bodyHtml,
                            List<Attachment> attachments, String status, boolean hasUnpublishedChanges, int version,
                            OffsetDateTime updatedAt, String updatedBy, OffsetDateTime publishedAt) {}

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record AdminPostSummary(long id, String boardKey, String title, String category, boolean pinned, String status,
                                   boolean hasUnpublishedChanges, int version, OffsetDateTime updatedAt, String updatedBy) {}

    public record AdminRecentPost(long id, String boardKey, String boardName, String title, String status, OffsetDateTime updatedAt) {}

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record PublicPostSummary(long id, long number, String title, OffsetDateTime publishedAt, boolean hasAttachment,
                                    String thumbUrl, String category, Boolean pinned) {}

    @JsonInclude(JsonInclude.Include.NON_ABSENT)
    public record PublicPostDetail(long id, String title, OffsetDateTime publishedAt, String bodyHtml, List<Attachment> attachments,
                                   String category) {}

    public record PageResult<T>(List<T> items, int page, int size, long total, int totalPages) {}

    public record AdminQuery(String board, String status, String q, int page, int size) {}

    public record PublicQuery(String q, String category, int page, Integer size) {}
}
