package io.hanui.cms.auth;

import java.io.Serializable;

/**
 * 세션에 두는 로그인 정보 — 계정 id와 로그인 때의 세션 버전만 (역할·사용 여부는 요청마다 DB에서 다시 읽는다).
 * 계정의 session_version이 바뀌면(비밀번호 초기화·변경, 사용 중지) 이 세션은 더 이상 통하지 않는다.
 */
public record SessionUser(long userId, int sessionVersion) implements Serializable {

    public static final String ATTRIBUTE = "HANUI_USER";
}
