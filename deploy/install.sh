#!/usr/bin/env bash
# HANUI CMS 설치·업그레이드 — 물어보는 값만 넣으면 설정 파일(.env)을 만들고 서비스를 켠다.
#   배포판 묶음: 압축을 푼 폴더에서 ./install.sh   (들어 있는 이미지를 불러온다 — 인터넷·빌드 필요 없음)
#   소스 저장소: ./deploy/install.sh               (이미지를 빌드한다)
# 이미 설치했으면(.env가 있으면) 묻지 않고 새 버전으로 바꾼다 — 먼저 백업할지 묻는다.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
env_file="$here/.env"
compose=(docker compose -f "$here/docker-compose.yml" --env-file "$env_file")

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
fail() { printf '\n[설치 중단] %s\n' "$*" >&2; exit 1; }

# ---- 0) 준비물
command -v docker >/dev/null || fail "Docker가 없습니다. Docker Engine 24 이상을 먼저 설치하세요 (docs/install.md 2장)."
docker info >/dev/null 2>&1 || fail "Docker가 켜져 있지 않거나 권한이 없습니다(sudo 또는 docker 그룹)."
docker compose version >/dev/null 2>&1 || fail "Docker Compose v2(docker compose 명령)가 없습니다."
command -v openssl >/dev/null || fail "openssl이 없습니다(비밀값을 만들 때 씀)."

mode=source
[ -d "$here/../apps" ] || mode=bundle
version="$(cat "$here/VERSION" 2>/dev/null || sed -n 's/^  "version": "\(.*\)",$/\1/p' "$here/../package.json" 2>/dev/null | head -1)"
version="${version:-latest}"
say "HANUI CMS $version 설치 ($([ "$mode" = bundle ] && echo '배포판 묶음' || echo '소스에서 빌드'))"

# ---- 1) 설정 파일 (처음 설치만)
upgrade=false
if [ -f "$env_file" ]; then
  upgrade=true
  echo "이미 설정 파일이 있습니다($env_file) — 설정은 그대로 두고 새 버전으로 바꿉니다."
else
  # 설정 파일 없이 데이터만 남아 있으면(업그레이드인데 .env를 안 옮김) 새 DB 비밀번호로는 이어 쓸 수 없다
  if docker volume inspect hanui-cms_db >/dev/null 2>&1; then
    fail "이미 설치된 데이터(Docker 볼륨 hanui-cms_db)가 있습니다. 업그레이드라면 이전 설치 폴더의 .env를 이 폴더($here)로 복사한 뒤 다시 실행하세요. 완전히 새로 설치하려면 먼저 docs/install.md 10장(삭제)을 따르세요."
  fi
  ask() { local q="$1" d="$2" v; read -r -p "$q [$d]: " v; echo "${v:-$d}"; }
  site_url="$(ask '공개 주소 (브라우저가 여는 주소, 끝에 / 없이)' 'http://localhost')"
  site_url="${site_url%/}"
  http_port="$(ask '밖에 여는 HTTP 포트' '80')"
  secure=false
  case "$site_url" in https://*) secure=true ;; esac
  sample="$(ask '시험·시연용 예시 구성(게시판·시작 페이지·메뉴)을 넣을까요? (y/N)' 'N')"
  case "$sample" in [yY]*) sample=true ;; *) sample=false ;; esac
  gov="$(ask '정부·공공기관 누리집인가요? 맨 위에 "공식 전자정부 누리집" 띠를 보입니다 (Y/n)' 'Y')"
  case "$gov" in [nN]*) gov=false ;; *) gov=true ;; esac
  echo "첫 관리자(admin) 비밀번호 — 영문·숫자·특수문자 중 3종류 8자 이상(또는 2종류 10자 이상), 아이디 포함 불가."
  echo "비워 두면 임시 비밀번호를 만들어 알려 줍니다(첫 로그인 때 변경)."
  read -r -s -p "첫 관리자 비밀번호: " admin_pw; echo
  case "$admin_pw" in *"'"*) fail "비밀번호에 작은따옴표(')는 쓸 수 없습니다(설정 파일 형식)." ;; esac
  umask 077
  cat > "$env_file" <<EOF
# HANUI CMS 설정 — install.sh가 만듦. 비밀값이 들어 있으니 다른 사람이 읽지 못하게 두고 저장소에 올리지 않는다.
HANUI_VERSION=$version
HANUI_SITE_URL=$site_url
HANUI_HTTP_PORT=$http_port
HANUI_COOKIE_SECURE=$secure
HANUI_FRONT_PROXY=127.0.0.1/32
HANUI_DB_PASSWORD=$(openssl rand -hex 24)
HANUI_RULES_TOKEN=$(openssl rand -hex 32)
HANUI_INITIAL_ADMIN_PASSWORD='$admin_pw'
HANUI_THEME=krds
HANUI_GOV_MASTHEAD=$gov
HANUI_SAMPLE_CONTENT=$sample
HANUI_SESSION_TIMEOUT=30m
HANUI_LOGIN_IP_MAX_ATTEMPTS=60
HANUI_DORMANT_DAYS=90
EOF
  chmod 600 "$env_file"
  echo "설정 파일을 만들었습니다: $env_file (본인만 읽기)"
  [ "$secure" = false ] && echo "※ HTTP 주소라 로그인 쿠키에 Secure를 붙이지 않습니다. 운영은 HTTPS로 바꾸세요(docs/install.md 5장)."
fi

# ---- 2) 업그레이드면 먼저 백업
if [ "$upgrade" = true ] && "${compose[@]}" ps -q db 2>/dev/null | grep -q .; then
  read -r -p "바꾸기 전에 백업할까요? (Y/n) " b
  case "$b" in [nN]*) echo "백업하지 않고 진행합니다." ;; *) "$here/backup.sh" ;; esac
  # 묶음의 버전으로 바꾼다
  if grep -q '^HANUI_VERSION=' "$env_file"; then sed -i.bak "s/^HANUI_VERSION=.*/HANUI_VERSION=$version/" "$env_file" && rm -f "$env_file.bak"
  else echo "HANUI_VERSION=$version" >> "$env_file"; fi
fi

# ---- 3) 이미지
if [ "$mode" = bundle ]; then
  say "이미지 불러오기 (몇 분 걸릴 수 있습니다)"
  gunzip -c "$here/images.tar.gz" | docker load
fi

# ---- 4) 켜기
say "서비스 켜기"
if [ "$mode" = bundle ]; then "${compose[@]}" up -d --no-build
else "${compose[@]}" up -d --build; fi

printf '켜지기를 기다리는 중'
for _ in $(seq 1 60); do
  status="$("${compose[@]}" ps --format '{{.Service}}={{.Health}}' 2>/dev/null || true)"
  if echo "$status" | grep -q 'backend=healthy' && echo "$status" | grep -q 'public=healthy'; then ok=1; break; fi
  printf '.'; sleep 5
done
echo
[ "${ok:-}" = 1 ] || fail "5분 안에 켜지지 않았습니다. 상태: docker compose -f $here/docker-compose.yml --env-file $env_file ps / 로그: ... logs backend"

# ---- 5) 안내
url="$(grep '^HANUI_SITE_URL=' "$env_file" | cut -d= -f2-)"
say "설치가 끝났습니다 (HANUI CMS $version)"
echo "- 공개 홈페이지: $url"
echo "- 관리자 화면:   $url/admin/  (아이디 admin)"
if [ "$upgrade" = false ] && [ "$(grep '^HANUI_INITIAL_ADMIN_PASSWORD=' "$env_file" | cut -d= -f2-)" = "''" ]; then
  temp="$("${compose[@]}" exec -T backend sh -c 'cut -d" " -f2 /data/initial-admin-password.txt' 2>/dev/null || true)"
  [ -n "$temp" ] && echo "- 첫 관리자 임시 비밀번호: $temp  (첫 로그인 때 바꾼 뒤, 서버의 임시 비밀번호 파일을 지우세요 — docs/install.md 4장)"
fi
echo "- 백업: $here/backup.sh (매일 cron 등록 권장)"
