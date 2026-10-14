-- 공개 메뉴 (계약 AdminMenu) — 한 사이트 = 한 행(id = 1). 분류·항목 구조는 통째로 JSON(순서가 곧 메뉴 순서), 저장은 version으로 충돌 확인.
-- 운영 설치는 빈 메뉴로 시작한다(기관별 구성으로 넣음). 개발은 hanui.dev-accounts=true면 시작 메뉴를 넣는다.
CREATE TABLE menu (
    id         SMALLINT    PRIMARY KEY CHECK (id = 1),
    groups     JSONB       NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(groups) = 'array'),
    version    INTEGER     NOT NULL DEFAULT 1,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by TEXT        NOT NULL DEFAULT '설치'
);
INSERT INTO menu (id) VALUES (1);
