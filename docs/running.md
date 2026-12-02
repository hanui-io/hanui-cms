# 레포별 실행 명령

`~/github/hanui-workspace`에서 **디렉터리를 옮기지 않고** 각 레포를 돌리는 방법.

> 이 폴더는 2026-12-02부터 **저장소가 아니다.** 세 레포를 나란히 담는 보통 폴더이고,
> 각 레포가 자기 변경을 직접 보여준다. 이 문서는 hanui-cms 저장소에 산다.

작업 공간 루트에는 `package.json`이 없다. 레포마다 독립이므로 `pnpm -C <경로>`로
그 레포 안에서 실행한다(`-C`는 `--dir`의 줄임).

```bash
pnpm -C hanui dev:docs      # cd 없이 hanui의 스크립트를 돌린다
```

---

## 포트 한눈에

| 포트     | 무엇                    | 명령                                      |
| -------- | ----------------------- | ----------------------------------------- |
| **3001** | KRDS Checker            | `node krds-checker/.../server.js`   |
| **3300** | CMS 퍼블릭 (Nuxt)       | `pnpm -C hanui-cms dev:public`      |
| **3400** | CMS 관리자 (Vite)       | `pnpm -C hanui-cms dev:admin`       |
| **3401** | CMS 관리자 → 실제 백엔드 | `pnpm -C hanui-cms dev:admin:backend` |
| **4000** | HANUI 문서 사이트       | `pnpm -C hanui dev:docs`            |
| **4010** | CMS mock API            | `pnpm -C hanui-cms mock`            |
| **4020** | CMS 백엔드 (Spring)     | `pnpm -C hanui-cms backend`         |
| **4030** | CMS 규칙 서버           | `pnpm -C hanui-cms rules`           |
| **4100** | Vue 샌드박스            | `pnpm -C hanui dev:vue`             |

포트가 겹치면 먼저 쓰던 쪽을 끈다: `lsof -ti:4000 | xargs kill`

---

## 처음 한 번

```bash
pnpm -C hanui install
pnpm -C hanui-cms install
npm  --prefix krds-checker/TalkFile_checker-v1 install   # 이쪽만 npm
```

세 레포는 각각 독립 저장소다. `hanui-workspace`는 2026-12-02에 저장소를 해체해
**세 레포를 담는 보통 폴더**가 됐다 — 그 아래에 나란히 clone하면 위 명령이 그대로 돈다.

```
hanui-workspace/
├── hanui/          github.com/hanui-io/hanui-io
├── hanui-cms/      github.com/hanui-io/hanui-cms
└── krds-checker/   원격 없음 — 남이 만든 것
```

---

## hanui — 컴포넌트 라이브러리 + 문서

```bash
pnpm -C hanui dev:docs     # 문서 사이트 4000
pnpm -C hanui dev:vue      # Vue 샌드박스 4100
pnpm -C hanui dev          # turbo로 전부 (보통 위 둘이면 된다)
```

빌드·검사:

```bash
pnpm -C hanui build                     # turbo run build
pnpm -C hanui lint
pnpm -C hanui build:cli                 # CLI만
pnpm -C hanui sizes:vue                 # CSS 두 방식 크기 비교
pnpm -C hanui --filter @hanui/vue test  # vitest
pnpm -C hanui --filter @hanui/vue build:styles   # CSS만 다시 (샌드박스가 바로 받음)
```

`node --test`로 도는 검사들(CI와 같은 것):

```bash
cd hanui
node --test apps/docs/src/lib/*.test.mjs
node --test packages/vue/src/styles/component-map.test.mjs
```

> **Vue 샌드박스** `/`(전체 묶음 CSS)와 `/split.html`(컴포넌트별 CSS)을 같은 화면으로
> 띄운다. **두 쪽이 달라 보이면 CSS 매핑이 빠진 것이다.** 컴포넌트를 올리거나
> KRDS를 갱신한 뒤에 한 번 본다 — [apps/vue-sandbox/README.md](https://github.com/hanui-io/hanui-io/blob/main/apps/vue-sandbox/README.md).

> `next dev`와 `next build`가 `.next`를 같이 쓴다. **문서 개발 서버를 켠 채로
> `build`를 돌리지 않는다.**

---

## hanui-cms — CMS (비공개, 작업용)

보통 **mock API를 먼저 띄우고** 화면을 연다.

```bash
pnpm -C hanui-cms mock         # 4010 — 넣은 데이터는 남는다
pnpm -C hanui-cms dev:public   # 3300 퍼블릭
pnpm -C hanui-cms dev:admin    # 3400 관리자
```

mock 계정: `admin / admin1234!`(기관 관리자), `editor / editor1234!`(콘텐츠 담당자).
처음 상태로 되돌리기: `pnpm -C hanui-cms mock:reset`

실제 백엔드로 붙일 때:

```bash
pnpm -C hanui-cms backend             # 4020 (Spring, Flyway 자동 적용)
pnpm -C hanui-cms dev:admin:backend   # 3401 — mock 대신 4020을 본다
```

검사:

```bash
pnpm -C hanui-cms typecheck
pnpm -C hanui-cms test
pnpm -C hanui-cms backend:test
pnpm -C hanui-cms backend:check       # SpotBugs — 경고 0이어야 한다
pnpm -C hanui-cms a11y                # 접근성 점검 — 아래 주의 참고(그냥 돌리면 실패한다)
pnpm -C hanui-cms contract:backend    # mock과 실제 백엔드 응답 대조
```

> **`a11y`는 운영 배치를 본다.** `/admin/` 접두사로 서비스되는 주소(기본 `localhost:8080`)를 전제하므로
> 개발 서버(3400)로는 로그인 뒤 주소를 기다리다 멈춘다. 비밀번호도 환경 변수로 줘야 한다:
> `A11Y_BASE=<배치 주소> A11Y_ADMIN_PASSWORD=<비밀번호> pnpm -C hanui-cms a11y`
> (결과는 `a11y/reports/<날짜>.json`·`.md`)

### 쇼케이스 그림 다시 찍기

hanui 문서 사이트의 `/showcase`는 **이 저장소의 실제 화면을 찍은 그림**을 싣는다.
모의 화면이 아니라서, 화면을 고치면 다시 찍어야 그림이 맞는다.

```bash
pnpm -C hanui-cms mock         # 4010
pnpm -C hanui-cms dev:public   # 3300
node hanui-cms/scripts/showcase-shots.mjs   # → hanui/apps/docs/public/showcase-screens/*.png
```

찍은 뒤 **hanui 저장소에 커밋한다**(그림이 그쪽에 산다). 화면을 더하거나 빼면
스크립트의 `SHOTS`와 `hanui/apps/docs/src/app/showcase/page.tsx`의 `SCREENS`를
**둘 다** 고친다 — 어긋나면 hanui의 `component-links.test.mjs`가 잡는다.

> 로컬 `@hanui/vue`를 물려 쓰려면 `HANUI_VUE_LOCAL=1`을 앞에 붙인다.
> 다른 위치면 `HANUI_VUE_LOCAL=/경로/packages/vue`.

---

## krds-checker — 남이 만든 점검 도구 (참고용)

우리가 만든 것이 아니라 받아 둔 코드다. **원격이 없고 올릴 계획도 없다.**
KRDS 점검 도구는 우리 것으로 새로 만들 예정이라, 지금은 동작을 참고하는 용도다.

**이 레포만 npm이다**(`package-lock.json`, 스크립트 없음). pnpm으로 설치하면
락파일이 두 벌이 되므로 npm을 쓴다.

```bash
npm --prefix krds-checker/TalkFile_checker-v1 install   # 처음 한 번
node krds-checker/TalkFile_checker-v1/server.js         # 3001
```

---

## ~/hanui-vue-test — 게시본 설치 확인

작업 공간 **밖**에 있는 별도 레포. npm에 올라간 `@hanui/vue`를 실제로 설치해
`files`(tarball에 무엇이 담겼는지)까지 확인한다 — 폴더 링크로는 못 잡는 부분.

```bash
pnpm -C ~/hanui-vue-test add @hanui/vue@<버전>
pnpm -C ~/hanui-vue-test dev
pnpm -C ~/hanui-vue-test build
```

> `pnpm-workspace.yaml`에 `minimumReleaseAge` 예외가 버전별로 적혀 있다. 갓 게시한
> 버전은 그 목록에 추가해야 설치된다 — 공급망 보호 장치라 **버전을 적어서** 푼다.

평소 컴포넌트 작업은 **옆 레포의 샌드박스**(`pnpm -C hanui dev:vue`)로 한다.
설치가 없어 빠르고, `exports` 경로 오타도 똑같이 잡힌다. 이 레포는 **게시 뒤 한 번**.

---

## 자주 쓰는 조합

```bash
# 문서 고치는 날
pnpm -C hanui dev:docs

# 컴포넌트 고치는 날 (CSS까지 다시 만들고 샌드박스로 확인)
pnpm -C hanui --filter @hanui/vue build:styles && pnpm -C hanui dev:vue

# CMS 화면 작업 (터미널 둘)
pnpm -C hanui-cms mock
pnpm -C hanui-cms dev:admin

# 올리기 전 (hanui)
pnpm -C hanui lint && \
  node --test hanui/apps/docs/src/lib/*.test.mjs && \
  node --test hanui/packages/vue/src/styles/component-map.test.mjs
```
