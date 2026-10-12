# hanui-vue-cms

KRDS·웹접근성 기반 **소규모 공공기관 대표 홈페이지 CMS**.

| 위치 | 역할 | 기술 |
| --- | --- | --- |
| `apps/public` | 방문자 사이트 (P01~P10) | Nuxt (SSR) |
| `apps/admin` | 관리자 CMS (M01~M13) | Vite + Vue SPA |
| `packages/views` | 공개 화면 본문 — 공개 앱과 관리자 미리보기(M06)가 함께 사용 | Vue |
| `packages/api` | API 계약 타입·클라이언트, 개발용 mock API 서버 | TypeScript |
| `packages/site-config` | 기관 정보·메뉴 구조 (Header·Footer·메뉴 데이터) | TypeScript |

UI 컴포넌트는 `@hanui/vue`(`../hanui/packages/vue`, KRDS 리소스 기반)를 사용한다.
구성 결정: `docs/project-notes/decisions.md` (2026-09-30).

## 개발

```bash
# 1) 컴포넌트 라이브러리 빌드 (변경 감시: pnpm --dir ../hanui/packages/vue dev)
pnpm --dir ../hanui/packages/vue build

# 2) 의존성 설치
pnpm install

# 3) mock API + 공개 사이트
pnpm mock          # http://localhost:4010 — 넣은 데이터는 packages/api/.mock-data에 저장돼 껐다 켜도 남음 (처음 상태로: pnpm mock:reset)
pnpm dev:public    # http://localhost:3300 (3000은 다른 프로젝트가 사용)
# 기관 테마로 보기: NUXT_PUBLIC_THEME=2000n pnpm dev:public  (기본 krds / 2000n = KRDS+기관 로고·푸터 링크 / 2000n-custom = 완전 기관 테마)
# 퍼블리싱 원본 CSS → 사이트 본문 CSS: pnpm site-css <원본.css> --rem-base 15 --strip .contents  (packages/site-config/src/site.css)
pnpm dev:admin     # http://localhost:3400  관리자 — mock 계정 admin / admin1234! (기관 관리자), editor / editor1234! (콘텐츠 담당자)
```

> 백엔드(전자정부 표준프레임워크 v5)가 붙기 전까지 데이터는 mock이다. mock 상태의 화면은 납품 완료로 보지 않는다.
