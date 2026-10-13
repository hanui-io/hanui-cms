# 의존성 보안 점검 — 근거 기록

검사: `pnpm security:deps` (osv-scanner 2.x, 백엔드는 실제 들어간 라이브러리 목록 SBOM(CycloneDX)으로, 화면은 `pnpm-lock.yaml`로).
SBOM 파일(`apps/backend/target/hanui-cms-backend.cdx.json`)은 납품·보안 점검 때 "사용 오픈소스 목록"으로도 쓴다.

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

| 취약점 | 판단 근거 |
|---|---|
| CVE-2026-47890 Spring MVC SSE 조각 렌더링 | SSE(SseEmitter)·조각 렌더링을 쓰지 않음 — JSON API만 (`grep` 확인) |
| CVE-2026-47884 Spring MVC XsltView | XSLT 화면을 쓰지 않음 |
| braces 3.0.3 (화면) | nuxt 빌드 때 개발자가 정한 파일 패턴에만. 배포 결과물(`.output`)에 없음 |
| node-forge 1.4.0 (화면) | nuxt 개발 서버의 자체 인증서 만들기에만. 배포 결과물에 없음 |

## 알아 둘 위험 — Spring Framework 6.2 계열의 공개 수정판

위 Spring 취약점 2건은 6.2 계열에 **공개(무료) 수정판이 없고 7.0.9에서만 고쳐졌다**(OSV: 6.2.19 = last_affected). 6.2 계열의 공개 지원이 끝난 것으로 보인다(정확한 종료일은 spring.io 지원 일정으로 확인 필요).
전자정부 표준프레임워크 5.0.x가 Spring 6.2 기반이라 지금은 이 계열을 쓴다. 앞으로 6.2에서만 고칠 수 없는 취약점이 **우리가 쓰는 기능**에 나오면:
1. 전자정부 프레임워크의 다음 버전(Spring 7 기반) 출시 여부 확인 → 올리기
2. 없으면 우회(기능 끄기·필터) + 근거 기록, 또는 상용 지원 검토
월 1회 `pnpm security:deps`로 확인한다.
