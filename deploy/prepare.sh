#!/usr/bin/env bash
# Docker 빌드 준비 — 옆 저장소(hanui)의 @hanui/vue를 지금 소스로 빌드해 deploy/vendor/hanui-vue.tgz로 묶는다.
# (npm에 올린 버전이 화면이 쓰는 기능보다 오래됐을 때. 새 버전을 npm에 올리면 이 단계 없이 버전 번호로 받는다)
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
hanui="${HANUI_REPO:-$here/../../hanui}"
[ -d "$hanui/packages/vue" ] || { echo "hanui 저장소를 찾지 못했습니다: $hanui (HANUI_REPO로 지정)"; exit 1; }
echo "[prepare] @hanui/vue 빌드: $hanui/packages/vue"
(cd "$hanui" && pnpm --filter @hanui/vue build >/dev/null)
mkdir -p "$here/vendor"
rm -f "$here"/vendor/*.tgz
(cd "$hanui/packages/vue" && npm pack --silent --pack-destination "$here/vendor" >/dev/null)
mv "$here"/vendor/hanui-vue-*.tgz "$here/vendor/hanui-vue.tgz"
echo "[prepare] 준비됨: deploy/vendor/hanui-vue.tgz"
