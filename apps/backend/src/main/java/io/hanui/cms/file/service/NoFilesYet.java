package io.hanui.cms.file.service;

import java.util.Collection;
import java.util.List;
import java.util.Set;
import org.springframework.stereotype.Component;

/**
 * 파일 기능(올리기·저장소)이 들어오기 전 — 어떤 파일도 없다. 그래서 첨부는 "다시 첨부하세요"로 거부되고
 * 본문의 /files/ 이미지는 외부 이미지로 검사된다(mock과 같은 결과). 파일 단계에서 files 테이블 조회로 바꾼다.
 */
@Component
public class NoFilesYet implements FileLookup {

    @Override
    public Set<String> existing(Collection<String> ids) {
        return Set.of();
    }

    @Override
    public List<Attachment> describe(List<String> ids) {
        return List.of();
    }
}
