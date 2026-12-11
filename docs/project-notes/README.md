# 프로젝트 기록

정부·공공기관 웹 구축 사업을 위한 HANUI·CMS·KRDS Checker의 의도, 판단 근거, 점검 기준, 할 일을 모은다.

| 문서 | 기록하는 내용 |
| --- | --- |
| [사업 목적](vision.md) | 왜 만드는지, 대상 사용자, 세 제품의 관계 |
| [첫 납품 범위와 합격 기준](first-delivery.md) | 대상 사용자, 첫 제품 기능, 검증 시나리오와 출고 기준 |
| [v1 로드맵](v1-roadmap.md) | 그누보드 기준 v1 범위와 1·2·3차 계획 |
| [사이트맵과 권한 구조](sitemap-and-permissions.md) | 공개·관리자 메뉴, 역할별 권한, 콘텐츠 상태와 첫 구현 순서 |
| [기술 선택 기록](decisions.md) | 선택의 배경, 현재 방향, 확정 여부, 재검토 조건 |
| [컴포넌트 체크리스트](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/component-checklist.md) | 구현·KRDS·웹접근성·사용성의 점검 기준 |
| [Vue 1차 점검 결과](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/vue-audit.md) | 핵심 컴포넌트 수정, 검증 환경·결과와 남은 문제 |
| [공지 화면 설계](notice-wireframes.md) | 관리자·공개 목록/작성/상세 와이어프레임, 필드와 상태 |
| [Vue 컴포넌트 목록](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/vue-inventory.md) | 125개 구현 파일의 export·개별 테스트 존재 여부 |
| [로컬 이전 기록](local-migration.md) | 경로, 복사 검증, 의존성 상태와 원본 보존 |
| [할 일과 진행 상태](tasks.md) | 확인된 현황, 우선순위, 다음 작업, 완료 근거 |
| [작업 정리 2026-09-30](work-summary-2026-09-30.md) | Vue 컴포넌트 21개 완성, KRDS 결함 처리, CMS 구성 확정과 진행 상태 |
| [백엔드 초기 점검](backend-audit.md) | 기존 Java 소스·빌드 상태·인증·게시 상태 위험 |
| [KRDS 소스 점검](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/krds-source-audit.md) | 공식 HTML Kit의 파일 구조, 토큰, 적용 판단 |

## 기록 방법

- 작업 재개 시 사업 목적, 최근 기술 선택, 할 일을 먼저 읽는다.
- 사용자가 설명한 현장 경험, 코드로 확인한 사실, 제안, 확정 결정을 구분한다.
- 중요한 방향이 바뀌면 기술 선택 기록에 날짜와 이유를 남긴다. 구현 상태는 할 일 문서에 반영한다.
- 완료한 일은 체크하고 검증 결과나 관련 파일을 기록한다. 실행하지 못한 검사는 미확인으로 남긴다.
- 체크리스트는 반복 사용하는 기준이다. 개별 컴포넌트의 결과는 별도 점검표에 기록한다.
- 같은 내용을 여러 문서에 복제하기보다 해당 문서로 연결한다.

이 폴더는 2026-12-02부터 hanui-cms 저장소에 있다. 원래는 `hanui-workspace` 저장소에 있었는데,
그 저장소를 해체하면서 옮겨 왔다(→ 루트 [CLAUDE.md](../../CLAUDE.md)). 옛 기록에 나오는 `repos/hanui-cms`
같은 경로는 그때의 작업 공간 기준이다.

## 작업 기록 (worklog)

작업하며 남기는 과정·증상·버린 길·수치는 [hanui의 docs/worklog/](https://github.com/hanui-io/hanui-io/blob/main/docs/worklog/README.md)에 있다. 블로그 글감의 1차 원천이다. 이 폴더(`project-notes`)는 **확정된 결정과 상태**를, worklog는 **과정의 날것**을 담는다.
