package io.hanui.cms.file.service;

import java.util.Collection;
import java.util.List;
import java.util.Set;

/** 올린 파일이 있는지 — 본문 주소 정리·첨부 확인·게시 전 검사가 쓴다 */
public interface FileLookup {

    /** 주어진 id 중 실제로 있는 파일 id */
    Set<String> existing(Collection<String> ids);

    /** id 순서대로 파일 정보 (없는 id는 빠진다) */
    List<Attachment> describe(List<String> ids);
}
