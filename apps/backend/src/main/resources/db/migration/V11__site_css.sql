-- 사이트 본문 CSS (계약 AdminSiteCss) — 저장할 때마다 새 버전 행. 가장 큰 version이 지금 CSS, 그 앞 10개가 되돌릴 수 있는 기록.
-- input: 올린 원본 {sources:[{name,css}], remBase, textBase?, wrapper, assets}, css: 본문 범위로 바꾼 결과(공개 주소가 그대로 내보냄).
-- asset_ids: 지금 CSS가 쓰는 이미지 파일 id(공개 파일 판정용). 지난 버전은 기록 10개만 남기고 지운다.
CREATE TABLE site_css_versions (
    version        INTEGER     PRIMARY KEY CHECK (version >= 1),
    input          JSONB       NOT NULL,
    css            TEXT        NOT NULL DEFAULT '',
    rules          INTEGER     NOT NULL DEFAULT 0,
    missing_images JSONB       NOT NULL DEFAULT '[]'::jsonb,
    removed        JSONB       NOT NULL DEFAULT '[]'::jsonb,
    classes        JSONB       NOT NULL DEFAULT '[]'::jsonb,
    asset_ids      JSONB       NOT NULL DEFAULT '[]'::jsonb,
    source_names   JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- 원본 파일 이름 (기록 목록·공개 주소가 원본 글자를 읽지 않게)
    source_count   INTEGER     NOT NULL DEFAULT 0,
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by     TEXT        NOT NULL
);
INSERT INTO site_css_versions (version, input, updated_by)
VALUES (1, '{"sources":[],"remBase":16,"wrapper":"","assets":{}}'::jsonb, '설치');
