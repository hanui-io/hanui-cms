package io.hanui.cms.file.service;

/** 파일을 쓰는 곳 (사이트 이미지 목록) */
public class FileUseVO {

    private String fileId;
    private long ownerId;
    private String label;

    public String getFileId() { return fileId; }
    public void setFileId(String fileId) { this.fileId = fileId; }
    public long getOwnerId() { return ownerId; }
    public void setOwnerId(long ownerId) { this.ownerId = ownerId; }
    public String getLabel() { return label; }
    public void setLabel(String label) { this.label = label; }
}
