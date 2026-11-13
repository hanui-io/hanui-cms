-- 게시판 목록 형태 (계약 1.3.0 AdminBoard.listType) — 'list' 제목 줄 목록 / 'gallery' 썸네일 카드 목록.
-- 이미 있는 게시판은 모두 일반 목록이므로 기본값 'list'로 채운다.
-- 썸네일은 글에 붙은 첫 이미지 첨부를 쓴다 — 대표 이미지 칸도, 파일 대체텍스트 칸도 두지 않는다.
-- 목록 카드 전체가 제목을 이름으로 갖는 하나의 링크이므로 썸네일은 장식(alt="")이고,
-- 사진 자체가 내용인 경우는 목록이 아니라 상세 화면 본문에서 다룬다(KWCAG 1.1.1·2.4.4).
ALTER TABLE boards
    ADD COLUMN list_type TEXT NOT NULL DEFAULT 'list'
        CHECK (list_type IN ('list', 'gallery'));
