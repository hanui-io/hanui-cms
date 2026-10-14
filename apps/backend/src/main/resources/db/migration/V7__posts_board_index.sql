-- 게시판별 게시글 수(postCount)·게시판 필터 — board_key 외래 키 색인 겸용 (독립 검토)
CREATE INDEX posts_board_status_idx ON posts (board_key, status);
