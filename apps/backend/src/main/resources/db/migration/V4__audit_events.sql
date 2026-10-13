-- 변경 기록(접속기록) — 계약 "변경 기록", 개인정보의 안전성 확보조치 기준 제8조(접속기록 보관·위변조 방지).
-- 누가(계정 id·아이디·이름은 그때 값 그대로), 언제, 어디서(IP), 무엇을(행동·대상), 결과. 비밀번호·임시 비밀번호·토큰은 남기지 않는다.
CREATE TABLE audit_events (
    id             BIGSERIAL PRIMARY KEY,
    at             TIMESTAMPTZ NOT NULL DEFAULT now(),
    actor_id       BIGINT,                 -- 계정 id (없는 아이디로 로그인 실패면 NULL)
    actor_username TEXT,
    actor_name     TEXT,
    action         TEXT        NOT NULL,   -- packages/api/src/audit-labels.ts AUDIT_ACTIONS 키
    target_type    TEXT,
    target_id      TEXT,
    target_label   TEXT,
    result         TEXT        NOT NULL CHECK (result IN ('success', 'denied', 'failure')),
    detail         TEXT,
    ip             TEXT
);
CREATE INDEX audit_events_at_idx ON audit_events (at);

-- 고치거나 지울 수 없게 — 앱 계정이 실수·악의로 기록을 바꾸지 못하도록 DB가 막는다.
-- (운영 권장: 마이그레이션 계정과 앱 계정을 나누면 앱 계정은 트리거도 끌 수 없다)
CREATE FUNCTION audit_events_append_only() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION '변경 기록은 고치거나 지울 수 없습니다.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_events_no_update BEFORE UPDATE OR DELETE ON audit_events
    FOR EACH ROW EXECUTE FUNCTION audit_events_append_only();
CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON audit_events
    FOR EACH STATEMENT EXECUTE FUNCTION audit_events_append_only();
