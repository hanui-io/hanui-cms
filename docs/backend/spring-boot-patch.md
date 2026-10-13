# Spring Boot 패치 버전 상향 근거 (3.5.6 → 3.5.16)

전자정부 표준프레임워크 호환성 확인 규칙 2(실행환경·Spring 버전 유지, **패치 버전에 한해 근거와 함께 최신 사용 허용**)에 따른 기록이다.

| 항목 | 내용 |
| --- | --- |
| 적용일 | 2026-10-13 |
| 실행환경 | 전자정부 표준프레임워크 **5.0.2** (`org.egovframe.rte:egovframe-rte-*:5.0.2`) — 변경 없음, 원본 JAR 그대로 |
| 기준 Spring Boot | 3.5.6 (`org.egovframe.boot:egovframe-boot-starter-parent:5.0.2`의 부모) |
| 적용 Spring Boot | **3.5.16** (같은 3.5 계열 패치) |
| 함께 바뀐 버전 | Spring Framework 6.2.11 → 6.2.19, Spring Security 6.5.5 → 6.5.11, Tomcat 10.1.55 등 Spring Boot 3.5.16이 관리하는 버전 |

## 이유

- **CVE-2026-40973** — Spring Boot 3.5.0 ~ 3.5.13 영향, 3.5.14에서 수정. 3.5.6은 영향 범위에 들어간다.
- 같은 3.5 계열 최신 패치(3.5.16)는 관리하는 하위 라이브러리의 알려진 취약점도 함께 해소한다.
- 전자정부 표준프레임워크 저장소에도 같은 상향 제안이 있다: [eGovFramework/egovframe-runtime#408](https://github.com/eGovFramework/egovframe-runtime/issues/408).

## 적용 방법 (apps/backend/pom.xml)

1. 부모를 `org.springframework.boot:spring-boot-starter-parent:3.5.16`으로 둔다.
2. `dependencyManagement`에서 Spring Framework BOM·Spring Security BOM을 Spring Boot가 정한 버전(`${spring-framework.version}`·`${spring-security.version}`)으로 먼저 가져오고,
3. 이어서 전자정부 버전 목록 `egovframe-boot-starter-parent:5.0.2`를 `import`로 가져온다 — 전자정부 실행환경 라이브러리는 5.0.2 그대로.

확인: `./mvnw dependency:tree`로 `egovframe-rte-*:5.0.2`, `spring-boot:3.5.16`, `spring-core:6.2.19`, `spring-security-core:6.5.11`. 백엔드 테스트 통과.

## 되돌리기·다음 상향

- 전자정부 표준프레임워크가 Spring Boot를 올린 부모(예: 5.0.3)를 내면, 부모를 다시 `egovframe-boot-starter-parent`로 바꾸고 위 BOM 두 개를 지운다.
- 이후 패치 상향도 같은 3.5 계열 안에서만, 이 문서에 이유와 버전을 덧붙인다.
