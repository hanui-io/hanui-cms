package io.hanui.cms.post.service;

import java.time.OffsetDateTime;

/** posts 행 (편집본 draft*·공개본 pub*) */
public class PostVO {

    private long id;
    private String boardKey;
    private String boardName;
    private String status;
    private int version;
    private OffsetDateTime createdAt;
    private OffsetDateTime updatedAt;
    private String updatedBy;
    private String draftTitle;
    private String draftCategory;
    private boolean draftPinned;
    private String draftBody;
    private String draftCompare;
    private String draftAttachmentsJson;
    /** 본문이 쓰는 파일 id(JSON) — 공개 파일 판정·사이트 이미지 */
    private String draftFileRefsJson;
    private String pubTitle;
    private String pubCategory;
    private Boolean pubPinned;
    private String pubBody;
    private String pubCompare;
    private String pubAttachmentsJson;
    private OffsetDateTime publishedAt;
    /** DB가 계산 — 편집본·공개본 정규화 본문이 다름 / 첨부가 다름 / 공개본에 첨부 있음 */
    private boolean bodyChanged;
    private boolean attachmentsChanged;
    private boolean pubHasAttachment;
    /** 갤러리 썸네일 주소 — 공개 목록 질의(selectPublic·selectPinnedPublic)에서만 채운다. 이미지 첨부가 없으면 null */
    private String pubThumbUrl;

    public long getId() { return id; }
    public void setId(long id) { this.id = id; }
    public String getBoardKey() { return boardKey; }
    public void setBoardKey(String boardKey) { this.boardKey = boardKey; }
    public String getBoardName() { return boardName; }
    public void setBoardName(String boardName) { this.boardName = boardName; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public int getVersion() { return version; }
    public void setVersion(int version) { this.version = version; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }
    public String getUpdatedBy() { return updatedBy; }
    public void setUpdatedBy(String updatedBy) { this.updatedBy = updatedBy; }
    public String getDraftTitle() { return draftTitle; }
    public void setDraftTitle(String draftTitle) { this.draftTitle = draftTitle; }
    public String getDraftCategory() { return draftCategory; }
    public void setDraftCategory(String draftCategory) { this.draftCategory = draftCategory; }
    public boolean isDraftPinned() { return draftPinned; }
    public void setDraftPinned(boolean draftPinned) { this.draftPinned = draftPinned; }
    public String getDraftBody() { return draftBody; }
    public void setDraftBody(String draftBody) { this.draftBody = draftBody; }
    public String getDraftCompare() { return draftCompare; }
    public void setDraftCompare(String draftCompare) { this.draftCompare = draftCompare; }
    public String getDraftFileRefsJson() { return draftFileRefsJson; }
    public void setDraftFileRefsJson(String draftFileRefsJson) { this.draftFileRefsJson = draftFileRefsJson; }
    public String getDraftAttachmentsJson() { return draftAttachmentsJson; }
    public void setDraftAttachmentsJson(String draftAttachmentsJson) { this.draftAttachmentsJson = draftAttachmentsJson; }
    public String getPubTitle() { return pubTitle; }
    public void setPubTitle(String pubTitle) { this.pubTitle = pubTitle; }
    public String getPubCategory() { return pubCategory; }
    public void setPubCategory(String pubCategory) { this.pubCategory = pubCategory; }
    public Boolean getPubPinned() { return pubPinned; }
    public void setPubPinned(Boolean pubPinned) { this.pubPinned = pubPinned; }
    public String getPubBody() { return pubBody; }
    public void setPubBody(String pubBody) { this.pubBody = pubBody; }
    public String getPubCompare() { return pubCompare; }
    public void setPubCompare(String pubCompare) { this.pubCompare = pubCompare; }
    public String getPubAttachmentsJson() { return pubAttachmentsJson; }
    public void setPubAttachmentsJson(String pubAttachmentsJson) { this.pubAttachmentsJson = pubAttachmentsJson; }
    public OffsetDateTime getPublishedAt() { return publishedAt; }
    public void setPublishedAt(OffsetDateTime publishedAt) { this.publishedAt = publishedAt; }
    public boolean isBodyChanged() { return bodyChanged; }
    public void setBodyChanged(boolean bodyChanged) { this.bodyChanged = bodyChanged; }
    public boolean isAttachmentsChanged() { return attachmentsChanged; }
    public void setAttachmentsChanged(boolean attachmentsChanged) { this.attachmentsChanged = attachmentsChanged; }
    public boolean isPubHasAttachment() { return pubHasAttachment; }
    public void setPubHasAttachment(boolean pubHasAttachment) { this.pubHasAttachment = pubHasAttachment; }
    public String getPubThumbUrl() { return pubThumbUrl; }
    public void setPubThumbUrl(String pubThumbUrl) { this.pubThumbUrl = pubThumbUrl; }
}
