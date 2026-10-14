-- 고정 페이지 (계약 AdminPage·PublicPage, 상태 규칙) — 편집본(draft_*)과 공개본(pub_*)을 한 행에.
-- 주소·템플릿·보호 여부는 바꿀 수 없다(납품 때 구성). published_at은 마지막으로 게시한 시각(게시글과 다름 — 계약).
-- 주소는 휴지통에 있어도 다른 페이지가 쓸 수 없다(UNIQUE).
CREATE TABLE pages (
    id                BIGSERIAL PRIMARY KEY,
    path              TEXT        NOT NULL UNIQUE CHECK (char_length(path) BETWEEN 1 AND 100),
    template          TEXT        NOT NULL CHECK (template IN ('basic', 'location', 'business-index')),
    protected         BOOLEAN     NOT NULL DEFAULT false,
    status            TEXT        NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unpublished', 'trashed')),
    version           INTEGER     NOT NULL DEFAULT 1,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by        TEXT        NOT NULL,
    draft_title       TEXT        NOT NULL,
    draft_body        TEXT        NOT NULL DEFAULT '',
    draft_compare     TEXT        NOT NULL DEFAULT '',
    draft_attachments JSONB       NOT NULL DEFAULT '[]'::jsonb,
    draft_fields      JSONB       NOT NULL DEFAULT '{}'::jsonb,
    draft_file_refs   JSONB       NOT NULL DEFAULT '[]'::jsonb,
    pub_title         TEXT,
    pub_body          TEXT,
    pub_compare       TEXT,
    pub_attachments   JSONB,
    pub_fields        JSONB,
    pub_file_refs     JSONB,
    published_at      TIMESTAMPTZ,
    CHECK (status = 'draft' OR status = 'trashed' OR published_at IS NOT NULL),
    CHECK (NOT protected OR status <> 'trashed')
);
CREATE INDEX pages_pub_attachments_idx ON pages USING gin (pub_attachments) WHERE status = 'published';
CREATE INDEX pages_pub_file_refs_idx   ON pages USING gin (pub_file_refs)   WHERE status = 'published';
