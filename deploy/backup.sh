#!/usr/bin/env bash
# 백업 — DB(pg_dump)와 데이터 폴더(올린 파일·로그·첫 관리자 비밀번호 파일)를 backups/에 날짜별로 남긴다.
# 사용: ./deploy/backup.sh [백업 폴더]   (매일 cron 등록 권장, 오래된 백업 정리·다른 장소 보관은 기관 정책)
set -euo pipefail
umask 077 # 백업에는 비밀번호 해시·비공개 첨부가 들어 있다 — 본인만 읽게
here="$(cd "$(dirname "$0")" && pwd)"
out="${1:-$here/../backups}"
stamp="$(date +%Y%m%d-%H%M%S)"
compose=(docker compose -f "$here/docker-compose.yml" --env-file "$here/.env")
mkdir -p "$out" && chmod 700 "$out"
db="$out/db-$stamp.dump"
data="$out/data-$stamp.tar.gz"
# 다 쓰기 전에는 .partial 이름으로 — 실패하면 지워서 멀쩡한 백업처럼 보이는 파일을 남기지 않는다
trap 'rm -f "$db.partial" "$data.partial"; echo "[backup] 실패 — 백업 파일을 남기지 않았습니다." >&2' ERR

echo "[backup] DB → $db"
"${compose[@]}" exec -T db pg_dump -U hanui -d hanui_cms -Fc > "$db.partial"
mv "$db.partial" "$db"

echo "[backup] 데이터 폴더 → $data"
# 로그는 쓰는 중이라 "읽는 동안 바뀜"(종료 코드 1)이 날 수 있다 — 그 경우는 정상으로 본다
set +e
"${compose[@]}" exec -T backend tar --warning=no-file-changed -czf - -C /data . > "$data.partial"
rc=$?
set -e
if [ "$rc" -gt 1 ]; then false; fi
gzip -t "$data.partial"
mv "$data.partial" "$data"
echo "[backup] 완료"
