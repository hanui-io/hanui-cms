-- 계정 정책 (decisions.md 2026-10-13 · 계정 정책): 동시 로그인 끊기, 비밀번호 변경 주기(기관 설정), 90일 미접속 사용 중지,
-- 임시 비밀번호 72시간, 직전 접속 정보.
ALTER TABLE admin_users
    ADD COLUMN password_changed_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN temp_password_expires_at TIMESTAMPTZ,              -- 임시 비밀번호(발급·초기화) 사용 기한
    ADD COLUMN activity_at              TIMESTAMPTZ NOT NULL DEFAULT now(), -- 미접속 판단 기준(로그인·다시 사용·초기화)
    ADD COLUMN last_login_ip            TEXT,
    ADD COLUMN prev_login_at            TIMESTAMPTZ,              -- 직전 접속 (로그인하면 지난 접속이 여기로)
    ADD COLUMN prev_login_ip            TEXT,
    ADD COLUMN session_end_reason       TEXT;                     -- 세션 버전을 올린 이유 (login-elsewhere·password·deactivated·dormant)

ALTER TABLE site_settings
    ADD COLUMN password_max_age_days  INTEGER NOT NULL DEFAULT 90 CHECK (password_max_age_days BETWEEN 0 AND 365), -- 0이면 주기 없음
    ADD COLUMN password_expiry_action TEXT    NOT NULL DEFAULT 'notice' CHECK (password_expiry_action IN ('notice', 'force'));
