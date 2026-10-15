package io.hanui.cms.file.service.impl;

import io.hanui.cms.file.service.FileUseVO;
import io.hanui.cms.file.service.FileVO;
import java.util.List;
import org.egovframe.rte.psl.dataaccess.EgovAbstractMapper;
import org.springframework.stereotype.Repository;

/** 파일 DAO (mapper/file/FileMapper.xml) */
@Repository("fileDAO")
public class FileDAO extends EgovAbstractMapper {

    public FileVO selectById(String id) { return selectOne("file.selectById", id); }
    /** 1,000개씩 나눠 묻는다 — DB 바인드 변수 한도(65,535)를 넘지 않게 */
    public List<FileVO> selectByIds(List<String> ids) {
        if (ids.isEmpty()) return List.of();
        List<FileVO> result = new java.util.ArrayList<>();
        for (int i = 0; i < ids.size(); i += 1000) result.addAll(selectList("file.selectByIds", ids.subList(i, Math.min(ids.size(), i + 1000))));
        return result;
    }
    public int insertFile(FileVO file) { return insert("file.insertFile", file); }
    public int replaceFile(FileVO file) { return update("file.replaceFile", file); }
    public boolean isPublic(String id) { return Boolean.TRUE.equals(selectOne("file.isPublic", id)); }
    public List<FileUseVO> selectPostRefs() { return selectList("file.selectPostRefs"); }
    public List<FileUseVO> selectPageRefs() { return selectList("file.selectPageRefs"); }
    public String selectLogoId() { return selectOne("file.selectLogoId"); }
    public List<String> selectSiteCssAssetIds() { return selectList("file.selectSiteCssAssetIds"); }
    public String selectImportDomains() { return selectOne("file.selectImportDomains"); }
}
