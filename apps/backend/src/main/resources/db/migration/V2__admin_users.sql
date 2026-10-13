-- 관리자 계정 (계약 M11 계정 관리·M13 내 계정). 비밀번호는 적응형 해시(BCrypt)만 저장한다.
CREATE TABLE admin_users (
    id                    BIGSERIAL   PRIMARY KEY,
    username              TEXT        NOT NULL UNIQUE,
    name                  TEXT        NOT NULL,
    role                  TEXT        NOT NULL CHECK (role IN ('admin', 'editor')),
    active                BOOLEAN     NOT NULL DEFAULT TRUE,
    must_change_password  BOOLEAN     NOT NULL DEFAULT FALSE,
    password_hash         TEXT        NOT NULL,
    session_version       INTEGER     NOT NULL DEFAULT 1,   -- 올리면 기존 세션이 모두 끊긴다(초기화·변경·사용 중지)
    last_login_at         TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    version               INTEGER     NOT NULL DEFAULT 1    -- 낙관적 잠금
);

-- 로그인 실패·잠금 — 입력한 아이디 기준(없는 아이디도 같은 규칙, 계정 존재를 흘리지 않게)
CREATE TABLE login_attempts (
    username      TEXT        PRIMARY KEY,
    fail_count    INTEGER     NOT NULL DEFAULT 0,
    locked_until  TIMESTAMPTZ,
    last_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
