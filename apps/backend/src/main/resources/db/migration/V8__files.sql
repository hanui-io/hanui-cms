-- 업로드 파일 (계약 Attachment) — 내용은 DB가 아니라 HANUI_DATA_DIR/files/{id}에 둔다(웹 루트 밖).
-- 공개 여부는 게시본-파일 참조 관계로 판정한다(글자 포함이 아니라 첨부 id·본문 img src·a href — 계약 "실제 백엔드 추가 요구").
CREATE TABLE files (
    id         TEXT PRIMARY KEY CHECK (id ~ '^[A-Za-z0-9_-]{1,80}$'),
    name       TEXT        NOT NULL,
    size       BIGINT      NOT NULL CHECK (size >= 0),
    mime_type  TEXT        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_by TEXT        NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 게시글 본문이 쓰는 파일 id (본문 정리 때 도우미가 img src·a href의 /files/{id}만 뽑는다)
ALTER TABLE posts
    ADD COLUMN draft_file_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN pub_file_refs   JSONB;

-- 공개 파일 판정(게시 중인 글의 첨부·본문 참조) — jsonb 포함(@>) 검색
CREATE INDEX posts_pub_attachments_idx ON posts USING gin (pub_attachments) WHERE status = 'published';
CREATE INDEX posts_pub_file_refs_idx   ON posts USING gin (pub_file_refs)   WHERE status = 'published';
