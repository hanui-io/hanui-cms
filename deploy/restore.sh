#!/usr/bin/env bash
# 복구 — backup.sh가 남긴 DB·데이터 묶음으로 되돌린다. 지금 내용은 지워진다(먼저 backup.sh로 백업).
# 백업을 받은 때와 같은 버전의 HANUI CMS로 복구한다(DB 구조가 버전마다 다를 수 있다).
# 사용: ./deploy/restore.sh backups/db-YYYYMMDD-HHMMSS.dump backups/data-YYYYMMDD-HHMMSS.tar.gz
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
db="${1:?DB 백업 파일(.dump)을 주세요}"
data="${2:?데이터 백업 파일(.tar.gz)을 주세요}"
compose=(docker compose -f "$here/docker-compose.yml" --env-file "$here/.env")

# 1) 멈추기 전에 백업 파일부터 확인한다 — 깨진 파일로 지금 내용을 지우지 않게
[ -r "$db" ] || { echo "DB 백업 파일을 읽을 수 없습니다: $db"; exit 1; }
[ -r "$data" ] || { echo "데이터 백업 파일을 읽을 수 없습니다: $data"; exit 1; }
gzip -t "$data" || { echo "데이터 백업 파일이 깨졌습니다: $data"; exit 1; }
"${compose[@]}" exec -T db pg_restore -l < "$db" > /dev/null || { echo "DB 백업 파일이 깨졌습니다: $db"; exit 1; }

read -r -p "지금 DB와 파일을 백업 내용으로 바꿉니다. 계속할까요? (yes) " answer
[ "$answer" = "yes" ] || { echo "취소했습니다."; exit 1; }

step="시작 전"
trap 'echo "[restore] 실패: $step 단계. 원인을 고친 뒤 다시 복구하세요. 서비스는 멈춰 있습니다(켜기: docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d)." >&2' ERR

step="서비스 멈춤"
echo "[restore] 백엔드·공개 사이트 멈춤"
"${compose[@]}" stop proxy public backend

step="DB 복구"
echo "[restore] DB 복구"
# 백업 뒤에 생긴 표까지 없애도록 스키마를 새로 만들고, 한 트랜잭션으로 넣는다(중간에 실패하면 아무것도 바뀌지 않음)
"${compose[@]}" exec -T db psql -U hanui -d hanui_cms -v ON_ERROR_STOP=1 -q \
  -c 'SET client_min_messages = warning' -c 'BEGIN' -c 'DROP SCHEMA public CASCADE' -c 'CREATE SCHEMA public AUTHORIZATION hanui' -c 'COMMIT'
"${compose[@]}" exec -T db pg_restore -U hanui -d hanui_cms --no-owner --single-transaction --exit-on-error < "$db"

step="데이터 폴더 복구"
echo "[restore] 데이터 폴더 복구"
# 임시 폴더에 다 푼 뒤에만 지금 파일과 바꾼다
"${compose[@]}" run --rm --no-deps -T --entrypoint sh backend -c '
  set -e
  rm -rf /data/.restore-tmp && mkdir /data/.restore-tmp
  tar -xzf - -C /data/.restore-tmp
  find /data -mindepth 1 -maxdepth 1 ! -name .restore-tmp -exec rm -rf {} +
  find /data/.restore-tmp -mindepth 1 -maxdepth 1 -exec mv {} /data/ \;
  rmdir /data/.restore-tmp' < "$data"

step="다시 시작"
echo "[restore] 다시 시작"
"${compose[@]}" up -d
echo "[restore] 완료 — 관리자 화면에서 내용 확인"
