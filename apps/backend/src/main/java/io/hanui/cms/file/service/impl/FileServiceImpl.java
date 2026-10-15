package io.hanui.cms.file.service.impl;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.hanui.cms.account.service.AdminUserVO;
import io.hanui.cms.audit.service.AuditAction;
import io.hanui.cms.audit.service.AuditDtos.Target;
import io.hanui.cms.audit.service.AuditService;
import io.hanui.cms.common.ApiException;
import io.hanui.cms.file.service.Attachment;
import io.hanui.cms.file.service.DocumentCheck;
import io.hanui.cms.file.service.FilePolicy;
import io.hanui.cms.file.service.FileService;
import io.hanui.cms.file.service.FileUseVO;
import io.hanui.cms.file.service.FileVO;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.egovframe.rte.fdl.cmmn.EgovAbstractServiceImpl;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 파일 — 형식(확장자·크기)·내용(머리 바이트, ZIP 문서 구성)을 확인하고 저장소(HANUI_DATA_DIR/files)에 둔다.
 * 규칙·문구는 file-policy.ts·mock과 같다. 올리기·바꾸기·가져오기는 변경 기록과 한 트랜잭션(기록 실패 → 저장 취소).
 * 공개 판정은 게시본-파일 참조 관계(첨부 id·본문 img src·a href)로 — 글자 포함이 아니다.
 */
@Service("fileService")
public class FileServiceImpl extends EgovAbstractServiceImpl implements FileService {

    private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};
    private static final int IDS_MAX = 100;

    private final FileDAO fileDAO;
    private final FileStorage storage;
    private final ImageImporter importer;
    private final AuditService auditService;
    private final ObjectMapper json;
    private final TransactionTemplate tx;

    public FileServiceImpl(FileDAO fileDAO, FileStorage storage, ImageImporter importer, AuditService auditService, ObjectMapper json,
                           PlatformTransactionManager transactionManager) {
        this.fileDAO = fileDAO;
        this.storage = storage;
        this.importer = importer;
        this.auditService = auditService;
        this.json = json;
        this.tx = new TransactionTemplate(transactionManager);
    }

    // ---------------------------------------------------------------- FileLookup (게시글·페이지가 쓴다)

    @Override
    public Set<String> existing(Collection<String> ids) {
        List<String> valid = ids.stream().filter(id -> id != null && FileStorage.ID.matcher(id).matches()).distinct().toList();
        return fileDAO.selectByIds(valid).stream().map(FileVO::getId).collect(Collectors.toSet());
    }

    @Override
    public List<Attachment> describe(List<String> ids) {
        Map<String, FileVO> found = new HashMap<>();
        List<String> valid = ids.stream().filter(id -> id != null && FileStorage.ID.matcher(id).matches()).distinct().toList();
        for (FileVO f : fileDAO.selectByIds(valid)) found.put(f.getId(), f);
        return ids.stream().filter(found::containsKey).map(id -> found.get(id).toAttachment()).toList();
    }

    // ---------------------------------------------------------------- 올리기·바꾸기·가져오기

    @Override
    public Attachment upload(AdminUserVO me, String originalName, long declaredSize, InputStream content) {
        String name = FilePolicy.baseName(originalName);
        precheck(name, declaredSize, false);
        Path temp = receive(content);
        try {
            long size = Files.size(temp);
            check(name, size, temp, false);
            FileVO file = newFile("up-", name, size, me);
            return tx.execute(s -> {
                if (fileDAO.insertFile(file) != 1) throw new IllegalStateException("파일 정보를 저장하지 못했습니다");
                auditService.success(AuditAction.FILE_UPLOAD, target(file), null);
                moveAfterCommit(temp, file.getId());
                return file.toAttachment();
            });
        } catch (IOException e) {
            throw unreadable();
        } finally {
            storage.discard(temp);
        }
    }

    @Override
    public Attachment replaceImage(AdminUserVO me, String id, String originalName, long declaredSize, InputStream content) {
        FileVO target = id == null || !FileStorage.ID.matcher(id).matches() ? null : fileDAO.selectById(id);
        if (target == null || !target.isImage()) throw ApiException.notFound("바꿀 이미지를 찾을 수 없습니다.");
        String name = FilePolicy.baseName(originalName);
        precheck(name, declaredSize, true);
        Path temp = receive(content);
        try {
            long size = Files.size(temp);
            check(name, size, temp, true);
            FileVO changed = new FileVO();
            changed.setId(id);
            changed.setName(name);
            changed.setSize(size);
            changed.setMimeType(FilePolicy.mimeOf(name));
            return tx.execute(s -> {
                if (fileDAO.replaceFile(changed) != 1) throw ApiException.notFound("바꿀 이미지를 찾을 수 없습니다.");
                auditService.success(AuditAction.FILE_REPLACE, target(changed), "이전: " + target.getName());
                moveAfterCommit(temp, id);
                return fileDAO.selectById(id).toAttachment();
            });
        } catch (IOException e) {
            throw unreadable();
        } finally {
            storage.discard(temp);
        }
    }

    @Override
    public Attachment importImage(AdminUserVO me, String url) {
        ImageImporter.Fetched fetched = importer.fetch(url, importDomains(), storage);
        try {
            String name = FilePolicy.baseName(fetched.name());
            check(name, fetched.size(), fetched.temp(), true);
            FileVO file = newFile("im-", name, fetched.size(), me);
            return tx.execute(s -> {
                if (fileDAO.insertFile(file) != 1) throw new IllegalStateException("파일 정보를 저장하지 못했습니다");
                auditService.success(AuditAction.FILE_IMPORT, target(file), url.length() > 300 ? url.substring(0, 300) : url);
                moveAfterCommit(fetched.temp(), file.getId());
                return file.toAttachment();
            });
        } catch (IOException e) {
            throw unreadable();
        } finally {
            storage.discard(fetched.temp());
        }
    }

    private static void precheck(String name, long declaredSize, boolean imagesOnly) {
        String error = FilePolicy.checkFile(name, declaredSize, imagesOnly);
        if (error != null) throw new ApiException(HttpStatus.BAD_REQUEST, error);
    }

    /** 형식·크기 → 머리 바이트 → (ZIP 문서) 구성 순서로 확인 — 안내 문구는 400 message (mock과 같음) */
    private static void check(String name, long size, Path temp, boolean imagesOnly) throws IOException {
        String error = FilePolicy.checkFile(name, size, imagesOnly);
        if (error == null) {
            byte[] head = new byte[16];
            int n;
            try (InputStream in = Files.newInputStream(temp)) {
                n = in.readNBytes(head, 0, head.length);
            }
            error = FilePolicy.checkSignature(name, Arrays.copyOf(head, n));
        }
        if (error == null) error = DocumentCheck.check(FilePolicy.extensionOf(name), temp);
        if (error != null) throw new ApiException(HttpStatus.BAD_REQUEST, error);
    }

    private Path receive(InputStream content) {
        try {
            return storage.receive(content);
        } catch (IOException e) {
            throw unreadable();
        }
    }

    /**
     * 커밋이 끝난 뒤에 임시 파일을 제자리로 옮긴다 — 커밋이 실패하면 디스크는 그대로(옛 내용 보존, 고아 파일 없음).
     * 커밋 뒤 옮기기가 실패하면(디스크 가득 등) 서버 로그에 남기고 오류로 알린다 — DB 행은 있으나 내용이 없는 상태라 내려받기는 404.
     */
    private void moveAfterCommit(Path temp, String id) {
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
            new org.springframework.transaction.support.TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    try {
                        storage.put(temp, id);
                    } catch (IOException e) {
                        egovLogger.error("파일 내용을 제자리로 옮기지 못했습니다 — 다시 올려야 합니다", e);
                        throw new IllegalStateException("파일을 저장하지 못했습니다", e);
                    }
                }
            });
    }

    private static FileVO newFile(String prefix, String name, long size, AdminUserVO me) {
        FileVO f = new FileVO();
        f.setId(prefix + UUID.randomUUID());
        f.setName(name);
        f.setSize(size);
        f.setMimeType(FilePolicy.mimeOf(name));
        f.setCreatedBy(me.getName());
        return f;
    }

    private static Target target(FileVO f) {
        return new Target("file", f.getId(), f.getName());
    }

    private static ApiException unreadable() {
        return new ApiException(HttpStatus.BAD_REQUEST, "파일을 읽지 못했습니다. 다시 선택하세요.");
    }

    private List<String> importDomains() {
        try {
            String raw = fileDAO.selectImportDomains();
            return raw == null ? List.of() : json.readValue(raw, STRING_LIST).stream().map(d -> d.trim().toLowerCase(java.util.Locale.ROOT)).toList();
        } catch (JsonProcessingException e) {
            return List.of();
        }
    }

    // ---------------------------------------------------------------- 조회

    @Override
    public List<Attachment> getFiles(String idsParam) {
        if (idsParam == null) return List.of();
        List<String> ids = Arrays.stream(idsParam.split(",")).map(String::trim).filter(s -> !s.isEmpty()).limit(IDS_MAX).toList();
        return describe(ids);
    }

    @Override
    public List<SiteImage> listSiteImages() {
        Map<String, List<Use>> uses = new LinkedHashMap<>();
        // 쓰는 곳 순서는 mock과 같다: 페이지 → 게시글 → (본문 CSS) → 로고
        for (FileUseVO u : fileDAO.selectPageRefs()) {
            List<Use> list = uses.computeIfAbsent(u.getFileId(), k -> new ArrayList<>());
            Use use = new Use("page", u.getOwnerId(), u.getLabel());
            if (!list.contains(use)) list.add(use);
        }
        for (FileUseVO u : fileDAO.selectPostRefs()) {
            List<Use> list = uses.computeIfAbsent(u.getFileId(), k -> new ArrayList<>());
            Use use = new Use("post", u.getOwnerId(), u.getLabel());
            if (!list.contains(use)) list.add(use);
        }
        for (String id : fileDAO.selectSiteCssAssetIds()) {
            List<Use> list = uses.computeIfAbsent(id, k -> new ArrayList<>());
            Use use = new Use("site-css", null, "본문 CSS");
            if (!list.contains(use)) list.add(use);
        }
        String logo = fileDAO.selectLogoId();
        if (logo != null) uses.computeIfAbsent(logo, k -> new ArrayList<>()).add(new Use("logo", null, "로고"));
        Map<String, FileVO> files = new HashMap<>();
        List<String> ids = new ArrayList<>(new LinkedHashSet<>(uses.keySet()));
        for (FileVO f : fileDAO.selectByIds(ids.stream().filter(id -> FileStorage.ID.matcher(id).matches()).toList())) files.put(f.getId(), f);
        List<SiteImage> result = new ArrayList<>();
        for (String id : ids) {
            FileVO f = files.get(id);
            if (f != null && f.isImage()) result.add(new SiteImage(f.getId(), f.getName(), f.getSize(), f.getMimeType(), "/files/" + f.getId(), uses.get(id)));
        }
        return result;
    }

    @Override
    public Download open(String id, boolean loggedIn) {
        if (id == null || !FileStorage.ID.matcher(id).matches()) return null;
        FileVO file = fileDAO.selectById(id);
        if (file == null) return null;
        boolean isPublic = fileDAO.isPublic(id);
        if (!isPublic && !loggedIn) return null; // 비공개 파일은 있는지도 알리지 않는다
        Path path = storage.pathOf(id);
        return Files.isRegularFile(path) ? new Download(file, path, isPublic) : null;
    }
}
