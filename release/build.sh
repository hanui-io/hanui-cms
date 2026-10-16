#!/usr/bin/env bash
# 배포판 묶음 만들기 — 빌드한 이미지와 설치에 필요한 파일을 하나로 묶는다(서버에서는 풀고 ./install.sh).
# 사용: ./release/build.sh [linux/amd64|linux/arm64]   (기본 linux/amd64 — 기관 서버 대부분. Apple Silicon에서도 에뮬레이션으로 빌드됨, 오래 걸림)
# 결과: dist/hanui-cms-<버전>-linux-<아키텍처>.tar.gz (+ .sha256)
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
platform="${1:-linux/amd64}"
arch="${platform#linux/}"
version="$(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$root/package.json" | head -1)"
[ -n "$version" ] || { echo "package.json에서 버전을 읽지 못했습니다."; exit 1; }
name="hanui-cms-$version-linux-$arch"
work="$root/dist/$name"
echo "[release] $name"

# 1) 이미지 빌드 (버전 태그) — 대상 아키텍처로
export HANUI_VERSION="$version" DOCKER_DEFAULT_PLATFORM="$platform"
# 빌드에는 설정 값이 필요 없지만 compose가 필수 변수를 확인하므로 빈 값 대신 자리 값을 준다
build_env="$(mktemp)"
trap 'rm -f "$build_env"' EXIT
printf 'HANUI_DB_PASSWORD=build\nHANUI_RULES_TOKEN=build\nHANUI_SITE_URL=http://localhost\nHANUI_VERSION=%s\n' "$version" > "$build_env"
docker compose -f "$root/deploy/docker-compose.yml" --env-file "$build_env" build
docker pull --platform "$platform" postgres:16-alpine

# 2) 묶음 폴더
rm -rf "$work" && mkdir -p "$work/docs"
images=(hanui-cms-backend:$version hanui-cms-rules:$version hanui-cms-public:$version hanui-cms-proxy:$version postgres:16-alpine)
for i in "${images[@]}"; do
  got="$(docker image inspect --format '{{.Architecture}}' "$i")"
  [ "$got" = "$arch" ] || { echo "[release] $i 이미지가 $got 입니다($arch 이어야 함)."; exit 1; }
done
echo "[release] 이미지 저장"
docker save "${images[@]}" | gzip > "$work/images.tar.gz"
# compose: build 줄을 뺀다(묶음에는 소스가 없다)
grep -v '^    build: ' "$root/deploy/docker-compose.yml" > "$work/docker-compose.yml"
cp "$root/deploy/install.sh" "$root/deploy/backup.sh" "$root/deploy/restore.sh" "$root/deploy/.env.example" "$work/"
echo "$version" > "$work/VERSION"
cp "$root/docs/install.md" "$work/docs/"
# 사용 설명서(HTML·PDF)를 새로 만들어 넣는다
if [ -f "$root/docs/manual/README.md" ]; then
  node "$root/docs/manual/build.mjs"
  cp -R "$root/docs/manual/dist/." "$work/docs/"
fi
[ -f "$root/LICENSE" ] && cp "$root/LICENSE" "$work/" || true
cat > "$work/README.txt" <<EOF
HANUI CMS $version (linux/$arch)

설치:   ./install.sh        (Docker Engine 24+ · Docker Compose v2 필요, 인터넷 필요 없음)
업그레이드: 새 묶음을 풀고, 이전 폴더의 .env를 새 폴더로 복사한 뒤 ./install.sh — 먼저 백업할지 묻습니다. (데이터는 Docker 볼륨에 있어 폴더와 상관없음)
백업:   ./backup.sh   복구: ./restore.sh <db.dump> <data.tar.gz>
설명서: docs/install.md (설치·운영), docs/ (사용 설명서)
EOF

# 3) 묶기
(cd "$root/dist" && tar -czf "$name.tar.gz" "$name" && shasum -a 256 "$name.tar.gz" > "$name.tar.gz.sha256")
rm -rf "$work"
echo "[release] 완료: dist/$name.tar.gz ($(du -h "$root/dist/$name.tar.gz" | cut -f1))"
