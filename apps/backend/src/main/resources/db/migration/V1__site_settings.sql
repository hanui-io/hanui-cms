-- 사이트 설정 (계약 AdminSiteSettings · PublicSite). 한 사이트 = 한 행(id = 1).
-- 처음 값은 가상 기관 — 실제 기관은 관리자 > 사이트 설정에서 바꾼다.
CREATE TABLE site_settings (
    id                    SMALLINT    PRIMARY KEY CHECK (id = 1),
    name                  TEXT        NOT NULL,
    logo_file_id          TEXT,
    address               TEXT        NOT NULL,
    phone                 TEXT        NOT NULL,
    hours                 TEXT        NOT NULL DEFAULT '',
    fax                   TEXT        NOT NULL DEFAULT '',
    copyright             TEXT        NOT NULL,
    identifier            TEXT        NOT NULL DEFAULT '',
    sns                   JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- [{kind, url}]
    content_style         TEXT        NOT NULL DEFAULT 'limited' CHECK (content_style IN ('limited', 'strict')),
    image_import_domains  JSONB       NOT NULL DEFAULT '[]'::jsonb,  -- ["seoul.go.kr"]
    version               INTEGER     NOT NULL DEFAULT 1,
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by            TEXT        NOT NULL DEFAULT ''
);

INSERT INTO site_settings (id, name, address, phone, hours, fax, copyright, updated_by)
VALUES (1, '한울진흥원(가상)', '(00000) 가상시 예시로 123 한울진흥원', '000-0000-0000', '평일 09시~18시', '000-0000-0001',
        '© 한울진흥원(가상). All rights reserved.', '설치');
