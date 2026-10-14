package io.hanui.cms.file.service;

import java.time.OffsetDateTime;

/** files 행 */
public class FileVO {

    private String id;
    private String name;
    private long size;
    private String mimeType;
    private OffsetDateTime createdAt;
    private String createdBy;
    private OffsetDateTime updatedAt;

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public long getSize() { return size; }
    public void setSize(long size) { this.size = size; }
    public String getMimeType() { return mimeType; }
    public void setMimeType(String mimeType) { this.mimeType = mimeType; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(OffsetDateTime createdAt) { this.createdAt = createdAt; }
    public String getCreatedBy() { return createdBy; }
    public void setCreatedBy(String createdBy) { this.createdBy = createdBy; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(OffsetDateTime updatedAt) { this.updatedAt = updatedAt; }

    public boolean isImage() {
        return mimeType != null && mimeType.startsWith("image/");
    }

    public Attachment toAttachment() {
        return new Attachment(id, name, size, mimeType, "/files/" + id);
    }
}
