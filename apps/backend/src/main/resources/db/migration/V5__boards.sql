-- 게시판 (계약 AdminBoard) — 주소(key)는 바꿀 수 없다. 분류는 JSON 배열.
CREATE TABLE boards (
    key        TEXT PRIMARY KEY CHECK (key ~ '^[a-z][a-z0-9-]{1,29}$'),
    name       TEXT        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 30),
    list_size  INTEGER     NOT NULL CHECK (list_size IN (10, 15, 20, 30)),
    categories JSONB       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(categories) = 'array'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    seq        BIGSERIAL   NOT NULL UNIQUE -- 만든 순서 (계약: 게시판 목록은 만든 순)
);
