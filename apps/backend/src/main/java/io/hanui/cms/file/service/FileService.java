package io.hanui.cms.file.service;

import io.hanui.cms.account.service.AdminUserVO;
import java.io.InputStream;
import java.nio.file.Path;
import java.util.List;

/** 파일 — 계약 /api/admin/files* · /api/admin/site-images · /files/{id} */
public interface FileService extends FileLookup {

    /** declaredSize: 받기 전에 형식·크기를 먼저 본다(허용하지 않는 파일을 디스크에 쓰지 않게) — 받은 뒤 실제 크기로 다시 확인 */
    Attachment upload(AdminUserVO me, String originalName, long declaredSize, InputStream content);

    Attachment replaceImage(AdminUserVO me, String id, String originalName, long declaredSize, InputStream content);

    Attachment importImage(AdminUserVO me, String url);

    List<Attachment> getFiles(String idsParam);

    List<SiteImage> listSiteImages();

    /** 내려받기 — 공개 파일이거나 로그인한 관리자면 내용, 아니면 null(404) */
    Download open(String id, boolean loggedIn);

    record Download(FileVO file, Path path, boolean isPublic) {}

    record Use(String kind, Long id, String label) {}

    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_ABSENT)
    record SiteImage(String id, String name, long size, String mimeType, String url, List<Use> usedBy) {}
}
