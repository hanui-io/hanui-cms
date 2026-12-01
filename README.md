# HANUI CMS

[![CI](https://github.com/hanui-io/hanui-cms/actions/workflows/ci.yml/badge.svg)](https://github.com/hanui-io/hanui-cms/actions/workflows/ci.yml)

KRDS·웹접근성 기반 **소규모 공공기관 대표 홈페이지 CMS**. 누구나 무료로 쓸 수 있는 오픈소스(MIT)입니다.

- 기술: Vue 3(Nuxt·Vite) + 전자정부 표준프레임워크 5(Spring Boot) + PostgreSQL, Docker Compose로 설치
- 화면 컴포넌트: [@hanui/vue](https://www.npmjs.com/package/@hanui/vue) (KRDS) · 문서: [hanui.io](https://hanui.io)
- 설치: [docs/install.md](docs/install.md) · 사용 설명서: [docs/manual](docs/manual/README.md)

| 위치 | 역할 | 기술 |
| --- | --- | --- |
| `apps/public` | 방문자 사이트 (P01~P10) | Nuxt (SSR) |
| `apps/admin` | 관리자 CMS (M01~M13) | Vite + Vue SPA |
| `packages/views` | 공개 화면 본문 — 공개 앱과 관리자 미리보기(M06)가 함께 사용 | Vue |
| `packages/api` | API 계약 타입·클라이언트, 개발용 mock API 서버 | TypeScript |
| `packages/site-config` | 기관 정보·메뉴 구조 (Header·Footer·메뉴 데이터) | TypeScript |

UI 컴포넌트는 npm의 `@hanui/vue`(KRDS 리소스 기반, 소스는 옆 저장소 `../hanui/packages/vue`)를 사용한다.
구성 결정: `docs/project-notes/decisions.md` (2026-09-30).

**설치(운영 서버)**: Docker Compose — [docs/install.md](docs/install.md) (`deploy/`).
**성능 시험**: [docs/performance.md](docs/performance.md) (`perf/`, k6).
**웹 접근성 점검**: [docs/a11y/checklist.md](docs/a11y/checklist.md) (`pnpm a11y` 자동 점검, `pnpm a11y:keyboard` 키보드 점검).

## 개발

```bash
# 1) 의존성 설치 (@hanui/vue는 npm 버전 — 잠금 파일 그대로)
pnpm install

# 2) mock API + 공개 사이트
pnpm mock          # http://localhost:4010 — 넣은 데이터는 packages/api/.mock-data에 저장돼 껐다 켜도 남음 (처음 상태로: pnpm mock:reset)
pnpm dev:public    # http://localhost:3300 (3000은 다른 프로젝트가 사용)
# 샘플 기관 테마로 보기: NUXT_PUBLIC_THEME=sample pnpm dev:public  (기본 krds / sample = KRDS + 기관 로고·푸터 링크 예시. 처음 설치 값의 샘플 기관명·로고는 HANUI)
# HTML·CSS·이미지 올리기 → 관리자 > 내용관리 > 파일 올리기, 또는 터미널: pnpm cms:upload <폴더> [--dry-run] [--publish]
pnpm dev:admin     # http://localhost:3400  관리자 — mock 계정 admin / admin1234! (기관 관리자), editor / editor1234! (콘텐츠 담당자)
```

**컴포넌트를 고치면서 확인할 때** — 옆 저장소(hanui)의 `@hanui/vue`를 npm 버전 대신 쓴다. `package.json`·잠금 파일은 바뀌지 않는다.

```bash
pnpm --dir ../hanui/packages/vue dev    # 옆 저장소에서 변경 감시 빌드 (dist 갱신)
HANUI_VUE_LOCAL=1 pnpm dev:admin        # 또는 dev:public · dev:admin:backend — 다른 위치면 HANUI_VUE_LOCAL=/경로/packages/vue
```

고친 내용을 hanui-cms에 쓰려면 hanui 저장소에서 `@hanui/vue` 새 버전을 게시하고(버전 올려 main에 push → release.yml이 npm 게시), 여기서 `pnpm up @hanui/vue -r`로 올린다.

### 백엔드 (apps/backend — 전자정부 표준프레임워크 5.0.2 · Spring Boot 3.5 · PostgreSQL · MyBatis)

준비(한 번): JDK 17, PostgreSQL 16 — macOS는 `brew install openjdk@17 postgresql@16 && brew services start postgresql@16`,
`createuser hanui && createdb -O hanui hanui_cms && createdb -O hanui hanui_cms_test`. `JAVA_HOME`이 JDK 17을 가리켜야 한다.

```bash
pnpm rules              # 본문 규칙 도우미 http://127.0.0.1:4030 — 백엔드가 본문 정리·게시 전 검사를 맡긴다(먼저 켠다)
pnpm backend            # http://localhost:4020 — DB 구조는 켤 때 자동 적용(Flyway, apps/backend/src/main/resources/db/migration)
pnpm backend:test       # 백엔드 테스트 (hanui_cms_test DB, 도우미는 테스트가 빈 포트에 스스로 띄움 — node 필요)
pnpm backend:check      # 정적 분석(SpotBugs + 보안 약점 FindSecBugs) — 경고 0이어야 한다
pnpm security:deps      # 라이브러리 취약점 검사(osv-scanner, 백엔드 SBOM + pnpm-lock) — 월 1회 이상
pnpm contract:backend   # 켜 둔 백엔드를 API 계약(openapi.yaml)으로 검사 — 구현한 동작만
```

- 설정은 환경 변수로: `HANUI_PORT`(기본 4020), `HANUI_DB_URL`, `HANUI_DB_USER`, `HANUI_DB_PASSWORD`(비밀값은 파일에 쓰지 않는다).
  운영: 세션 쿠키는 기본 Secure(HTTPS 필요, 개발 http는 local 설정이 끔). 리버스 프록시 뒤면 `HANUI_FORWARD_HEADERS=native` + `HANUI_TRUSTED_PROXIES`(프록시 IP 정규식).
  첫 관리자: `HANUI_INITIAL_ADMIN_PASSWORD`(비밀번호 규칙 검사) 또는 `HANUI_DATA_DIR/initial-admin-password.txt`(본인만 읽기, 첫 로그인 뒤 삭제).
- 지금 구현: 공개 기관 정보, 로그인·로그아웃·내 정보·내 비밀번호(세션 쿠키 HANUI_SESSION + CSRF), 계정 관리·계정 정책, 변경 기록, 게시판, 게시글(첨부 제외 — 파일 단계에서). 오류 응답 ErrorBody. 화면은 아직 mock(4010)을 쓴다.
- 본문 규칙 도우미(`packages/api/src/rules/server.ts`): 화면과 같은 TS 규칙으로 본문을 정리·검사한다. 내부 주소에만 둔다(`HANUI_RULES_HOST` 기본 127.0.0.1, `HANUI_RULES_PORT` 4030). 백엔드는 `HANUI_RULES_URL`로 찾고, `HANUI_RULES_TOKEN`을 쓰면 양쪽에 같은 값. 도우미가 꺼져 있으면 글 저장은 503(잠시 후 다시)이고 `/actuator/health`가 DEGRADED(200) — 로그인·공개 조회는 되므로 DOWN이 아니다.
- 상태 확인 `/actuator/health`, 로그 `HANUI_DATA_DIR/logs`(서버·접속, 90일). 운영 안내: `docs/backend/audit-log.md`, `docs/backend/dependency-security.md`.
- 계정: `pnpm backend`(local 설정)는 처음 켤 때 시험 계정 admin / admin1234!, editor / editor1234!를 만든다. 운영은 `HANUI_INITIAL_ADMIN_PASSWORD`로 첫 관리자(admin)를 만들거나, 없으면 임시 비밀번호를 한 번만 로그에 남긴다(첫 로그인 때 변경). 운영(HTTPS)은 `HANUI_COOKIE_SECURE=true`.
- VS Code Java 확장이 켜져 있으면 같은 `target/`을 동시에 빌드해 테스트가 "클래스를 찾을 수 없음"으로 실패할 수 있다 — 잠시 뒤 다시 실행.

> 백엔드(전자정부 표준프레임워크 v5)가 붙기 전까지 데이터는 mock이다. mock 상태의 화면은 납품 완료로 보지 않는다.
