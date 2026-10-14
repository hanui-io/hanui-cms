package io.hanui.cms.file.service;

/** 첨부·파일 정보 (계약 Attachment) — url은 상대 주소 /files/{id} */
public record Attachment(String id, String name, long size, String mimeType, String url) {}
