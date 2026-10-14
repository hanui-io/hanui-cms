package io.hanui.cms.file.web;

import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.auth.Roles;
import io.hanui.cms.common.ApiException;
import io.hanui.cms.file.service.Attachment;
import io.hanui.cms.file.service.FileService;
import io.hanui.cms.file.service.FileService.Download;
import io.hanui.cms.file.service.FileService.SiteImage;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * 파일 — 올리기·정보 조회(모든 역할), 이미지 바꾸기·사이트 이미지(기관 관리자), 외부 이미지 가져오기(모든 역할), 내려받기(/files/{id}).
 * 내려받기: 공개 파일은 누구나(60초 캐시), 그 밖은 로그인한 관리자만(캐시 안 함), 아니면 404. 이미지는 inline·문서는 attachment, nosniff.
 */
@RestController
public class FileController {

    private final FileService fileService;
    private final io.hanui.cms.account.service.AccountService accountService;

    public FileController(FileService fileService, io.hanui.cms.account.service.AccountService accountService) {
        this.fileService = fileService;
        this.accountService = accountService;
    }

    @PostMapping(value = "/api/admin/files", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    public Attachment upload(@AuthenticationPrincipal AdminUserVO me, @RequestParam(value = "file", required = false) MultipartFile file) throws IOException {
        if (file == null) throw new ApiException(HttpStatus.BAD_REQUEST, "파일을 선택하세요.");
        return fileService.upload(me, file.getOriginalFilename(), file.getSize(), file.getInputStream());
    }

    @GetMapping("/api/admin/files")
    public List<Attachment> getFiles(@RequestParam(required = false) String ids) {
        return fileService.getFiles(ids);
    }

    @PutMapping(value = "/api/admin/files/{fileId}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Attachment replace(@AuthenticationPrincipal AdminUserVO me, @PathVariable String fileId,
                              @RequestParam(value = "file", required = false) MultipartFile file) throws IOException {
        Roles.requireAdmin(me, "이미지를 바꿀 권한이 없습니다.");
        if (file == null) throw new ApiException(HttpStatus.BAD_REQUEST, "파일을 선택하세요.");
        return fileService.replaceImage(me, fileId, file.getOriginalFilename(), file.getSize(), file.getInputStream());
    }

    @GetMapping("/api/admin/site-images")
    public List<SiteImage> siteImages(@AuthenticationPrincipal AdminUserVO me) {
        Roles.requireAdmin(me, "사이트 이미지를 바꿀 권한이 없습니다.");
        return fileService.listSiteImages();
    }

    @PostMapping("/api/admin/files/import")
    @ResponseStatus(HttpStatus.CREATED)
    public Attachment importImage(@AuthenticationPrincipal AdminUserVO me, @RequestBody(required = false) Map<String, Object> body) {
        Object url = body == null ? null : body.get("url");
        return fileService.importImage(me, url instanceof String s ? s : null);
    }

    @GetMapping("/files/{fileId}")
    public ResponseEntity<Resource> download(@AuthenticationPrincipal AdminUserVO me, @PathVariable String fileId) {
        // 임시 비밀번호(변경 필요) 상태는 관리자 API와 같이 비공개 파일도 막는다
        Download d = fileService.open(fileId, me != null && !accountService.requiresPasswordChange(me));
        if (d == null) throw ApiException.notFound("파일을 찾을 수 없습니다.");
        boolean inline = d.file().isImage();
        return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(d.file().getMimeType()))
            .header(HttpHeaders.CONTENT_DISPOSITION, (inline ? ContentDisposition.inline() : ContentDisposition.attachment())
                .filename(d.file().getName(), StandardCharsets.UTF_8).build().toString())
            .cacheControl(d.isPublic() ? CacheControl.maxAge(60, TimeUnit.SECONDS).cachePublic() : CacheControl.noStore().cachePrivate())
            .header("X-Content-Type-Options", "nosniff")
            .body(new FileSystemResource(d.path()));
    }
}
