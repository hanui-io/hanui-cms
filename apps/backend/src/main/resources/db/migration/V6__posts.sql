-- 게시글 (계약 AdminPost·PublicPost, 상태 규칙) — 편집본(draft_*)과 공개본(pub_*)을 한 행에.
-- 공개본은 게시할 때만 편집본을 복사한다. published_at은 처음 게시한 시각(다시 게시해도 그대로).
-- *_compare: 미게시 변경 판정용 정규화 본문(body-compare.ts), *_attachments: 첨부 파일 id 배열(JSON).
CREATE TABLE posts (
    id                BIGSERIAL PRIMARY KEY,
    board_key         TEXT        NOT NULL REFERENCES boards (key),
    status            TEXT        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unpublished', 'trashed')),
    version           INTEGER     NOT NULL DEFAULT 1,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by        TEXT        NOT NULL,
    draft_title       TEXT        NOT NULL,
    draft_category    TEXT,
    draft_pinned      BOOLEAN     NOT NULL DEFAULT false,
    draft_body        TEXT        NOT NULL DEFAULT '',
    draft_compare     TEXT        NOT NULL DEFAULT '',
    draft_attachments JSONB       NOT NULL DEFAULT '[]'::jsonb,
    pub_title         TEXT,
    pub_category      TEXT,
    pub_pinned        BOOLEAN,
    pub_body          TEXT,
    pub_compare       TEXT,
    pub_attachments   JSONB,
    published_at      TIMESTAMPTZ,
    CHECK (status = 'draft' OR status = 'trashed' OR published_at IS NOT NULL)
);
CREATE INDEX posts_public_idx ON posts (board_key, published_at DESC) WHERE status = 'published';
CREATE INDEX posts_updated_idx ON posts (updated_at DESC);
