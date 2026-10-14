package io.hanui.cms.page.service;

import java.time.OffsetDateTime;

/** pages 행 (편집본 draft*·공개본 pub*) */
public class PageVO {

    private long id;
    private String path;
    private String template;
    private boolean protectedPage;
    private String status;
    private int version;
    private OffsetDateTime createdAt;
    private OffsetDateTime updatedAt;
    private String updatedBy;
    private String draftTitle;
    private String draftBody;
    private String draftCompare;
    private String draftAttachmentsJson;
    private String draftFieldsJson;
    private String draftFileRefsJson;
    private String pubTitle;
    private String pubBody;
    private String pubAttachmentsJson;
    private String pubFieldsJson;
    private OffsetDateTime publishedAt;
    private boolean bodyChanged;
    private boolean attachmentsChanged;
    private boolean fieldsChanged;

    public long getId() { return id; }
    public void setId(long id) { this.id = id; }
    public String getPath() { return path; }
    public void setPath(String path) { this.path = path; }
    public String getTemplate() { return template; }
    public void setTemplate(String template) { this.template = template; }
    /** DB 칸 protected (자바 예약어라 이름만 다름) */
    public boolean isProtected() { return protectedPage; }
    public void setProtected(boolean value) { this.protectedPage = value; }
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
    public String getDraftBody() { return draftBody; }
    public void setDraftBody(String draftBody) { this.draftBody = draftBody; }
    public String getDraftCompare() { return draftCompare; }
    public void setDraftCompare(String draftCompare) { this.draftCompare = draftCompare; }
    public String getDraftAttachmentsJson() { return draftAttachmentsJson; }
    public void setDraftAttachmentsJson(String v) { this.draftAttachmentsJson = v; }
    public String getDraftFieldsJson() { return draftFieldsJson; }
    public void setDraftFieldsJson(String v) { this.draftFieldsJson = v; }
    public String getDraftFileRefsJson() { return draftFileRefsJson; }
    public void setDraftFileRefsJson(String v) { this.draftFileRefsJson = v; }
    public String getPubTitle() { return pubTitle; }
    public void setPubTitle(String pubTitle) { this.pubTitle = pubTitle; }
    public String getPubBody() { return pubBody; }
    public void setPubBody(String pubBody) { this.pubBody = pubBody; }
    public String getPubAttachmentsJson() { return pubAttachmentsJson; }
    public void setPubAttachmentsJson(String v) { this.pubAttachmentsJson = v; }
    public String getPubFieldsJson() { return pubFieldsJson; }
    public void setPubFieldsJson(String v) { this.pubFieldsJson = v; }
    public OffsetDateTime getPublishedAt() { return publishedAt; }
    public void setPublishedAt(OffsetDateTime publishedAt) { this.publishedAt = publishedAt; }
    public boolean isBodyChanged() { return bodyChanged; }
    public void setBodyChanged(boolean v) { this.bodyChanged = v; }
    public boolean isAttachmentsChanged() { return attachmentsChanged; }
    public void setAttachmentsChanged(boolean v) { this.attachmentsChanged = v; }
    public boolean isFieldsChanged() { return fieldsChanged; }
    public void setFieldsChanged(boolean v) { this.fieldsChanged = v; }
}
