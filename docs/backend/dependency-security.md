# 의존성 보안 점검 — 근거 기록

검사: `pnpm security:deps` (osv-scanner 2.x, 백엔드는 실제 들어간 라이브러리 목록 SBOM(CycloneDX)으로, 화면은 `pnpm-lock.yaml`로).
SBOM 파일(`apps/backend/target/hanui-cms-backend.cdx.json`)은 납품·보안 점검 때 "사용 오픈소스 목록"으로도 쓴다.

## 2026-12-02 점검 — 화면(npm) 쪽

GitHub가 열린 경보 **86건**(critical 2, high 20)을 알려 와서 확인했다.

### 86건의 정체

| 출처 | 건수 | 조치 |
|---|---|---|
| `pnpm-lock.yaml` | 67 | 아래 — 락파일이 낡아서 생긴 것 |
| `docs/project-notes/verification/vue-2026-09-21/package-lock.json` | 19 | 파일 이름을 `package-lock.snapshot.json`으로 바꿨다 |

검증 기록 쪽 19건은 **고칠 수 없는 과거 스냅숏**이다(2026-09-21에 무엇이 깔렸는지를 적어 둔 기록). Dependabot이 이것을 살아있는 매니페스트로 읽어 경보를 냈다. 기록은 남겨야 하므로 이름만 바꿔 스캔 대상에서 뺐다 — 내용은 그대로다.

critical 2건은 **같은 권고 하나**(GHSA-ghv9-86vm-4v8m, cross-spawn)가 두 락파일에 걸려 두 번 세어진 것이었다.

### 고친 것

`pnpm-lock.yaml`의 67건은 중복을 걷어내면 18개 패키지이고, **전부 선언 범위 안에 패치 버전이 있었다** — 락파일만 낡은 상태였다. `pnpm update -r`로 범위 내 갱신(메이저 승급 없음):

| 패키지 | 전 | 후 | 대표 이유 |
|---|---|---|---|
| cross-spawn | 7.0.6 | 7.1.2 | GHSA-ghv9-86vm-4v8m (critical) — Windows 배치 파일 명령 주입 |
| node-forge | 1.4.0 | 1.4.4 | 경보 21건. 이전 점검에서 "해당 없음"으로 뒀지만 수정판이 나왔다 |
| nuxt | 4.5.x | 4.7.1 | 경로 규칙 우회·오류 내용 노출 등 |
| vite | 8.3.x | 8.4.0 | GHSA 4건 |
| vitest·@vitest/mocker | 4.0.x | 4.1.12 | |
| undici | 8.x | 8.14.0 | |
| ws | 8.x | 8.23.1 | |
| 그 외 | | | terser·seroval·fast-uri·launch-editor·serialize-javascript |

범위 내 갱신으로 따라오지 않는 셋만 `pnpm-workspace.yaml`의 `overrides`에 넣었다. 이유는 그 파일 주석에 적었다.

| 패키지 | 후 | 막고 있던 것 |
|---|---|---|
| tar | 8.0.5 | `@vercel/nft` → `@mapbox/node-pre-gyp`가 `^7.4.0` 선언. 7.5.24에 high 16건 |
| minimatch | 11.0.10 | `@vue/language-core`(9.0.9), `editorconfig`·`readdir-glob`(10.2.6) |
| glob | 14.0.7 | 13.0.7의 GHSA-qxr8-q827-836c |

이전 점검에서 "해당 없음"으로 뒀던 **braces·node-forge 두 항목은 패치 버전이 깔려 해당 없음이 되었으므로 `osv-scanner.toml`에서 지웠다.**

### osv-scanner의 오탐 4건 (위험 수용이 아니다)

nuxt 4.7.1에서 nuxt·`@nuxt/nitro-server` 관련 4건이 "수정판 없음"으로 계속 잡힌다. OSV 데이터에 nuxt affected 항목이 둘 있어서다:

- `{introduced 4.0.0, fixed 4.6.4}` ← 우리는 4.7.1, 여기서 벗어났다
- `{introduced 3.0.0}` ← **닫히지 않은 범위.** 영구 미수정인 3.x 대역을 뜻하는데 osv-scanner가 4.x에도 적용한다

GitHub Dependabot은 같은 권고를 해결로 본다. `osv-scanner.toml`에 근거를 적고 2027-06-30까지 걸러 둔다(위험을 받아들인 것이 아니라 도구의 대역 구분 한계다).

### 검증

`pnpm typecheck`·`pnpm test`(테스트 파일 35개 통과·2개 건너뜀)·`pnpm build` 통과. `osv-scanner scan -L pnpm-lock.yaml` **문제 0건**.
`pnpm a11y`는 **미측정** — 이 검사는 `/admin/` 접두사로 서비스되는 운영 배치(기본 `localhost:8080`)를 전제로 하고,
개발 서버(3400, 접두사 없음)로는 로그인 뒤 주소를 기다리다 멈춘다. 의존성 변경과 무관한 기존 제약이다.
관리자 화면을 실제로 띄워 로그인·Tiptap 에디터(3.35로 올랐다)·표 넣기까지 확인했고, 공개 사이트는 콘솔 오류 0건.

> 이때 의존성과 무관한 **기존 결함**을 하나 찾아 같이 고쳤다: 표 넣기 버튼이 만든 표가 곧바로 간편 편집을 잠갔다.
> 자세한 내용은 `docs/project-notes/decisions.md`.

---

## 2026-10-14 점검

### 고친 것 (같은 계열의 수정판으로 올림 — `apps/backend/pom.xml`, `pnpm-workspace.yaml`)

| 라이브러리 | 전 | 후 | 이유(대표) |
|---|---|---|---|
| tomcat-embed-* | 10.1.55 | 10.1.61 | CVE-2026-65905 등 (10.1.58은 배포되지 않은 번호) |
| jackson-core·databind | 2.19.2 | 2.21.7 | 다형성 검증 우회(CVE-2026-54512·54513), 파서 DoS |
| postgresql(JDBC) | 42.7.11 | 42.7.12 | GHSA-j92g-9f8w-j867 |
| micrometer | 1.15.4 | 1.15.12 | GHSA-g3pr-3p32-fp23 등 |
| commons-lang3 | 3.17.0 | 3.18.0 | GHSA-j288-q9x7-2f5v |
| log4j-api | 2.25.3 | 2.25.5 | GHSA-qv9r-c865-cp47 |
| simple-git(화면, nuxt 개발 도구) | 3.36.0 | 4.x | GHSA-x6jw-m9v5-85vh 등 — 개발 도구는 설정에서 꺼 둠 |

다음 Spring Boot 패치가 이 버전 이상을 정하면 pom의 덮어쓰기 줄은 지운다. 바꾼 뒤 백엔드 테스트 30개·실서버 계약 검사·화면 테스트·공개 사이트 빌드 통과.

### 해당 없음으로 판단 (`osv-scanner.toml`, 2027-01-31까지 — 그때 다시 검토)

> 화면 쪽 두 항목(braces·node-forge)은 2026-12-02에 패치 버전이 깔려 지웠다.

| 취약점 | 판단 근거 |
|---|---|
| CVE-2026-47890 Spring MVC SSE 조각 렌더링 | SSE(SseEmitter)·조각 렌더링을 쓰지 않음 — JSON API만 (`grep` 확인) |
| CVE-2026-47884 Spring MVC XsltView | XSLT 화면을 쓰지 않음 |

## 알아 둘 위험 — Spring Framework 6.2 계열의 공개 수정판

위 Spring 취약점 2건은 6.2 계열에 **공개(무료) 수정판이 없고 7.0.9에서만 고쳐졌다**(OSV: 6.2.19 = last_affected). 6.2 계열의 공개 지원이 끝난 것으로 보인다(정확한 종료일은 spring.io 지원 일정으로 확인 필요).
전자정부 표준프레임워크 5.0.x가 Spring 6.2 기반이라 지금은 이 계열을 쓴다. 앞으로 6.2에서만 고칠 수 없는 취약점이 **우리가 쓰는 기능**에 나오면:
1. 전자정부 프레임워크의 다음 버전(Spring 7 기반) 출시 여부 확인 → 올리기
2. 없으면 우회(기능 끄기·필터) + 근거 기록, 또는 상용 지원 검토
월 1회 `pnpm security:deps`로 확인한다.
