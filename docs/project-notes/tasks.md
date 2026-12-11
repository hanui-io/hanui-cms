# 할 일과 진행 상태

마지막 정리: 2026-10-01

작업 모델 원칙: Luna Light를 기본으로 사용하고, 각 단계의 실행 검증을 완료한다. 설계·보안·접근성·권한·대규모 변경·최종 출고 검토처럼 판단 강도가 필요한 시점에는 더 강한 모델 검토가 필요하다고 사용자에게 알린다. 검증 실패 상태는 OK로 기록하지 않는다. 자세한 결정은 [기술 선택 기록](decisions.md)을 참고한다.

현재 목표: v0 CMS의 공지 작성→미리보기→게시→공개 조회 세로 흐름을 구현한다. 지금은 `repos/hanui-cms`에서 공개 앱(Nuxt) 화면을 조립하는 중이다(→ [작업 정리](work-summary-2026-09-30.md)).
Vue 컴포넌트(`@hanui/vue`)는 KRDS 리소스를 vendor로 그대로 쓰며, 원본 결함은 `_hanui-fixes.scss`로만 보완한다(→ [기술 선택](decisions.md) 2026-09-22·09-30).

상시 규칙: UI 컴포넌트를 바꾸면 Storybook 스토리와 브라우저 화면 확인을 함께 갱신한다.

## 완료한 확인

- [x] 전체 사업 목적과 세 제품의 역할 문서화 → [사업 목적](vision.md)
- [x] Vue 집중을 검토하는 배경 기록 → [기술 선택 기록](decisions.md)
- [x] React·Vue 구현과 테스트 파일 존재 확인
  - React 기본 구현 파일 78개, 컴포넌트 테스트 파일 41개(블록 포함)
  - Vue 구현 파일 125개, 컴포넌트 테스트 파일 36개
  - Vue는 하위 구성 요소가 별도 파일이므로 두 수치를 기능 개수로 직접 비교하지 않는다.
- [x] React 필수 파일의 Git 삭제 상태 확인
  - `packages/react/package.json`, `src/variables.css`, `tailwind.preset.ts`, `README.md`, `LICENSE`
  - 삭제 이유는 미확인. 복원하지 않음.
  - → 2026-10-01 재확인: git 이력상 삭제된 적이 없고 현재 추적·존재한다. iCloud 복사본 작업 폴더에서만 보인 상태로 판단, 해결.
- [x] 기존 테스트 실행 시도 결과 기록
  - React·Vue 테스트가 출력 없이 지연돼 중단함. 통과·실패 결과는 미확인.

## 2026-12-11 · 저장소 상태 점검

- [x] CI와 같은 검사(클라우드 세션, Node 22.23·pnpm 10.17): `install --frozen-lockfile`·`typecheck` 통과, `test` 테스트 파일 35개 통과·2개 건너뜀(테스트 265개 통과·15개 건너뜀), `build` 통과
- [ ] 백엔드 테스트 — **이 세션에서는 미측정.** `maven.egovframe.go.kr`가 네트워크 허용 목록에 없어 POM을 못 읽었다. GitHub CI(`8b9231e`)에서는 93개 모두 통과했다
- [x] Dependabot 열린 경보 0건. 12-02 실패 실행(`verification/vue-2026-09-21`)은 락파일 이름을 바꾸기(`20b176c`) 전의 것이라 해결된 상태다
- [x] 쇼케이스 스크립트 결함 수정: 공지 상세·CMS 페이지에서 '이 페이지의 구성'이 왼쪽 메뉴를 덮은 채 찍혔다. 원인은 fullPage 캡처 중 KRDS transition이 움직이는 도중의 프레임 → `animations: 'disabled'`. 6장을 다시 찍어 확인했다. 보통 창 크기 조절로는 재현되지 않아 방문 화면의 결함은 아니다. **hanui에 이미 커밋된 그림이 같은 상태인지는 미확인**(이 세션은 hanui 저장소를 못 읽음)
- [ ] 글꼴 미적재 → [hanui-io/hanui-cms#7](https://github.com/hanui-io/hanui-cms/issues/7): Pretendard GOV `@font-face`와 대체 글꼴이 모두 없다. 설치하지 않은 방문자는 영문·숫자를 바탕체로 본다. 제품 동작 변경이라 승인 대기
- 열린 이슈: [#3](https://github.com/hanui-io/hanui-cms/issues/3) 백엔드 테스트 순서 의존(CI 가림막), [#6](https://github.com/hanui-io/hanui-cms/issues/6) 공개 사이트 favicon, [#7](https://github.com/hanui-io/hanui-cms/issues/7) 글꼴

## 첫 납품 제품 · 현재 우선 작업

### 오픈소스 공개 준비 (2026-10-16, 다음 주 이어서)

- [x] 고객(2000n) 테마·이미지·실제 기관 정보 제거, 기본 로고·처음 설치 기관명을 HANUI로(V12 마이그레이션), MIT LICENSE, gitleaks 검사(유출 0건), 공식 전자정부 누리집 띠 설치 설정(`HANUI_GOV_MASTHEAD`) — hanui-cms `main` 푸시
- [ ] 사용 설명서 캡처 28장 다시 찍기(HANUI 로고) — 예시 구성으로 새로 설치한 Docker에서 `pnpm manual:capture`. 기존 8080 설치(1.0.0)는 데이터가 있어 건드리지 않음
- [ ] 공개 저장소 만들기 — 비공개 저장소 이력에 고객 이미지가 남아 있어 이력 없이 새 첫 커밋으로. 이름 결정 필요(추천 `oddodd-io/hanui-cms`, 지금 비공개 저장소는 이름 바꿔 보관). 올리기 직전 사용자 확인

- [x] 첫 대상 확정: 소규모 공공기관 대표 홈페이지(사용자 선택)
- [x] [첫 납품 범위와 합격 기준](first-delivery.md) 초안 작성 — 상세 범위는 제안이며 검증 전
- [x] v1 범위와 차수 확정 → [v1 로드맵](v1-roadmap.md) (그누보드 기준, 회원 제외, 1·2·3차, 2026-10-01)
- [ ] 첫 제품 기능 F01~F13과 내부 출고 기준 G01~G07 검토·확정 — 1차 완료 기준으로 사용하기로 확정, 항목별 세부 검토는 남음
- [ ] 적용 KRDS 판본·웹접근성 기준 원문과 실제 점검 항목 매핑
- [x] [공개·관리자 사이트맵과 권한 구조](sitemap-and-permissions.md) 초안 작성 — 설계이며 구현·검증 전
- [x] [공지 목록·작성·상세 와이어프레임과 필드·상태](notice-wireframes.md) 초안 작성
- [ ] 역할·리비전·파일 공개 규칙을 API·데이터 모델에 반영
- [ ] A01~A02에 필요한 Vue 컴포넌트를 우선 검증 — 진행 중: 필요한 컴포넌트는 완성(21개, 2026-09-30). CMS 화면에 조립해 SSR·실화면으로 확인하는 단계 남음
- [ ] A01~A02를 전자정부 표준프레임워크 v5 백엔드·DB와 연결
- [ ] 공개 하위 페이지 KRDS 배치·타이포그래피 브라우저 확인 (2026-10-12 구현 — [기록](decisions.md)): 1681px 이상·1680px 이하·1023px 이하·767px 이하에서 사이드 메뉴·현재 위치·이 페이지의 구성 위치, 스크롤 시 현재 항목, 제목 크기. 테스트·타입 검사만 통과, 화면 미확인
- [ ] 2000n 다시 가져오기 — 파일 올리기에서 `lst_info` → "목록 → 구역(h3)"으로 골라 제목·이 페이지의 구성이 잡히는지 확인 (`tit_square`는 기본 지움)

## 백엔드 · 확정 기술과 적용 준비

- [x] 백엔드 전자정부 표준프레임워크 v5 사용 확정 → [기술 선택 기록](decisions.md)
- [ ] 공식 저장소의 v5 릴리스·태그와 JDK·Spring Boot 호환 버전 확인
- [ ] 기존 백엔드 소스와 빌드 설정 유무 점검, 재사용·보완 범위 정리
- [ ] 사용할 공통컴포넌트와 CMS 전용 기능 구분
- [x] 프론트 연동용 API 계약 정리 (2026-10-02, hanui-cms `bccd713`): `packages/api/openapi.yaml`(OpenAPI 3.1) — 공개 7·관리자 약 40개 동작, 스키마, 오류 형식, 상태 코드, 인증(HttpOnly 세션 쿠키 + CSRF)·본문 재생성·파일 시그니처 확인 등 보안 기본값(→ decisions.md 2026-10-02, 제안). Redocly 검사 통과(`pnpm --filter @hanui-cms/api lint:contract`). 계약 테스트 `contract.test.ts`: mock을 4999 포트로 띄워 공개 조회·로그인·게시판·게시글(충돌·게시 전 검사)·파일·페이지(보호 거부)·메뉴·설정·계정(마지막 관리자·권한 거부)·임시 비밀번호·변경 기록 시나리오의 요청·응답을 스키마로 검사, 검사기 음성 시험 포함. 테스트 86개 통과
  - 발견·수정: 관리자 API가 임시 비밀번호 상태에서 403, 세션 끝남에서 401을 돌려주는데 계약에 빠져 있었음(계약 테스트가 잡음) → 모든 관리자 동작에 401·403 명시
  - 남은 것: 백엔드 연결 때 관리자 클라이언트를 쿠키·CSRF 방식으로 전환, 같은 시나리오를 실제 서버에 돌리기, 계약 변경 절차(버전 표기) 정하기
- [ ] v5 기반 최소 백엔드 빌드·실행·DB 연결 검증
- [ ] 웹 접근성 점검 G03 (2026-10-16 진행 중) — hanui-cms `docs/a11y/checklist.md`(KWCAG 2.2 33개)
  - 자동(`pnpm a11y`, axe 4.14·화면 36개×PC·320px): 처음 위반 8곳(키보드로 못 미는 가로 스크롤)·넘침 3화면 → 0건. 오탐 1건(CodeMirror) 근거 기록. 대비 직접 계산 661곳 → 선택 상자 3.08:1 발견
  - 키보드(`pnpm a11y:keyboard`): 건너뛰기·주메뉴·검색·로그인·글 작성·오류·메뉴 22개 통과, 초점 표시 7화면 통과
  - 고침: 라이브러리 Table 넘침 시 키보드 스크롤(@hanui/vue 0.3.1 게시), 본문 표 래퍼, 320px 넘침 3곳, 선택 상자 대비(라이브러리 커밋 — 0.3.2 게시 대기), **로그인 만료 2분 전 안내·연장(KWCAG 2.2.1, 계약 1.2.0)**
  - 남은 것: @hanui/vue 0.3.2 게시·반영 뒤 대비 재계산, 사람 확인(화면낭독기 청취 — 사용자가 맡음, 기본 선택 상자 방향키, 확대 200·400%, CSS 끄고 순서, HTML 검사기, 납품 콘텐츠)
- [x] mock ↔ 백엔드 대조 시험·계약 정리 (2026-10-15, 계약 1.1.1): `pnpm contract:parity` — 같은 요청(비정상 입력 포함 112개)을 mock과 실제 백엔드에 보내 상태 코드·오류 코드·오류 칸 비교. 처음 20곳 다름 → 모두 맞춤
  - 백엔드 기준으로 mock 수정: version 빠짐 400(fieldErrors.version)·정수 아님 400, 요청 형식 오류(깨진 JSON·객체 아닌 본문·칸 종류 다름·숫자 아닌 계정 번호) 400 "요청 형식이 올바르지 않습니다.", 목록 status·변경 기록 category·result 400, 기록 날짜·쪽 형식 400, 메뉴 항목 id 새로 붙이기
  - 백엔드·mock 함께: 아이디 없는 로그인은 잠금 횟수에 세지 않고 401 (빈 아이디가 "잠겼습니다"로 답하던 것)
  - 확인: api 테스트 142·백엔드 86·실서버 계약 14·대조 1(112개 같음)·관리자 75·정적 분석 0, 브라우저(mock)로 글 저장·게시·메뉴 분류 추가 저장·사이트 설정 저장
  - 남은 것: 대조 시험에 파일 올리기(multipart)·공개 API 세부(쪽 크기 등) 확장
- [x] 백엔드 게시판 (2026-10-14, hanui-cms): 목록·조회·추가·수정, 중복 409(동시 8건 중 1건만 성공 확인), 담당자 403·거부 기록, 변경 기록(바뀐 내용), 화면·서버 같은 규칙(fixture 비교), 비정상 입력 시험 포함. 백엔드 테스트 36개·실서버 계약 검사 8개·정적 분석 0. 남은 것: postCount는 게시글 단계에서 실제 수로
- [x] 백엔드 게시글 + 본문 규칙 Node 도우미 (2026-10-14, hanui-cms `63fdc67`): 상태 규칙 표 전부, 낙관적 잠금(동시 6건 중 1건만 성공), 게시 전 검사 issues, 공개 목록 상단고정·번호·검색·분류, 변경 기록. 도우미는 화면과 같은 TS 규칙(정답 예제 일치 — TS·Java 양쪽 시험), 일꾼 스레드·작업 시간 제한·겹침 깊이 제한(독립 검토 High: <div> 20만 번으로 도우미 멈춤 → 422/400), 정리 후 길이 확인, 목록은 본문 안 읽음, 도우미 없으면 503·상태 DEGRADED(200)
  - 브라우저 확인(Playwright, 관리자 3401·공개 3301을 실제 백엔드에 연결): 로그인(세션 쿠키+CSRF)·직전 접속, 게시판 목록, 글 작성(onclick·script는 서버가 지움), 화면 게시 전 검사(h2 막음), 게시, 공개 목록(공지 줄 + 번호 1)·상세 화면, 세션 끊긴 뒤 로그인 화면·원래 화면 복귀. 공개 메뉴 404는 메뉴 백엔드 미구현(예정)
  - 남은 것: 첨부(파일 단계) — version 빠짐·status=bogus 차이는 2026-10-15 대조 시험으로 정리(아래)
- [x] 백엔드 파일 (2026-10-14, hanui-cms): 올리기(확장자·크기·시그니처 + HWPX·DOCX·XLSX 내부 구성), 정보 조회, 이미지 바꾸기·사이트 이미지(기관 관리자), 외부 이미지 가져오기(SSRF: 허용 도메인·내부망 거부·확인한 주소로만 연결·리다이렉트 3번 재검사·10초·20MB·헤더 제한), 내려받기(게시 중 글의 첨부·본문 img/a 참조만 공개, 휴지통이면 다시 비공개, 임시 비밀번호 세션은 비공개 파일 불가). 게시글 첨부 연결
  - 확인: 백엔드 테스트 62개, 실서버 계약 검사 10개, 정적 분석 0, 브라우저(관리자에서 PDF 첨부·본문 이미지 올리기 → 게시 전 방문자 404 → 게시 후 200 → 공개 상세에 이미지·한글 이름 PDF 내려받기)
  - 독립 검토(Critical·High 없음) 반영: 긴 확장자 이름 500, 본문 파일 참조 상한(500)·있는 파일만 저장·조회 나눠서, 커밋 뒤 파일 이동(커밋 실패 시 옛 내용 보존), 임시 파일 정리, 가져오기 헤더 제한·리다이렉트 본문 안 읽음·DNS 시간 제한·특수 IPv6 대역, 받기 전 형식 확인, 예전 도우미 응답 감지
  - 남은 것: 페이지·본문 CSS·사이트 설정(로고·허용 도메인)의 파일 사용은 각 기능 백엔드 때 공개 판정·사이트 이미지에 추가. 미사용 파일 정리는 1차 범위 밖
- [x] 백엔드 고정 페이지 (2026-10-14, hanui-cms): 목록·추가(기관 관리자)·저장(템플릿 칸만)·게시(마지막 게시 시각)·게시 중단·휴지통·복원, 보호 페이지는 게시 중단·휴지통 막음(서비스·SQL·DB 제약 3중), 공개 페이지·하위 목록, 페이지 파일 공개, 개발용 시작 페이지 8개(mock과 같은 fixtures/dev-pages.json)
  - 확인: 백엔드 테스트 69개, 실서버 계약 검사 11개, 정적 분석 0. 브라우저: 관리자 페이지 목록(보호·하위 묶음) → 오시는 길 대표전화 바꿔 게시 → 공개 화면 반영, 예약 주소(board/x) 안내, 새 페이지(about/history) 추가·작성·게시 → 공개, 사업 목록 하위(초안 제외)
  - 독립 검토(High 없음) 반영: 템플릿 칸에 객체(NUL 키) → 500을 400으로, 지도 주소 유니코드 공백(JS와 같게), 칸 순서, 공개 주소 앞뒤 /, 시작 페이지 한 번에 넣기, 정렬, 칸 500자 상한(화면·서버)
  - menuGroup은 메뉴 단계에서 채움(완료)
- [x] 백엔드 메뉴 (2026-10-14, hanui-cms): 설정·저장(기관 관리자, 분류 7개·이름 20자·있는 게시판·페이지만·같은 대상 한 번·버전 확인), 연결 대상 상태(초안·게시 중단·휴지통 사유), 공개 메뉴, 페이지 목록의 메뉴 분류, 개발용 시작 메뉴(mock과 같은 fixtures/dev-menu.json)
  - 확인: 백엔드 테스트 75개, 실서버 계약 검사 12개, 정적 분석 0. 브라우저: 관리자 메뉴 설정에서 기관안내에 연혁 추가·저장 → 공개 주메뉴·왼쪽 메뉴에 연혁, 공개 화면 콘솔 오류 0(메뉴 404 사라짐), 관리자 페이지 목록이 메뉴 분류별로 묶임
  - 독립 검토(High 없음) 반영: 공개 메뉴가 게시글 수 세는 쿼리를 매번 돌리던 것 → 이름만 읽는 쿼리, 버전 숫자 글자 허용, 항목 배열 아니면 무시, 오류 순서 고정, mock 분류 목록 없음 400
  - 항목 id 새로 붙이기: 2026-10-15 mock도 같게, 계약 1.1.1에 적음
- [x] 백엔드 사이트 설정 저장 (2026-10-15, hanui-cms): 조회·저장(기관 관리자, settings-validation 같은 규칙·fixture 비교, 로고는 올린 이미지만, 비밀번호 주기 빼면 유지, 변경 기록은 바뀐 칸 이름만), 공개 기관 정보 로고
  - 확인: 브라우저 — 대표전화·운영시간·로고·허용 도메인 저장 → 공개 바닥글·머리글 로고 반영, 방문자 로고 열림(확인 뒤 원래 값으로 되돌림)
  - 독립 검토 반영: JsonNode로 받는 본문의 NUL → 500(설정·메뉴·CSS 모두) → 요청 본문 전체 NUL 검사(400), SNS 주소 2048자(화면·서버), 제외 범위 좁힘
- [x] 백엔드 본문 CSS (2026-10-15, hanui-cms): 상태·올리기·되돌리기(Node 도우미 site-css.ts로 본문 범위 변환, fixture와 같은 결과), 이미지 짝은 CSS가 쓰는 이미지 파일만, 버전 10개, 공개 CSS(text/css, 지금 버전이면 1년 캐시, 버전별 메모리 캐시), CSS 이미지 공개·사이트 이미지 목록
  - 확인: 백엔드 테스트 85개, 실서버 계약 검사 14개(계약 동작 전체), 정적 분석 0. 브라우저 — 파일 올리기에서 CSS 등록 → 공개 본문에만 적용(16px/26px, 머리글 17px 그대로), 본문 CSS 화면에서 되돌리기
  - 독립 검토 반영: 공개 조회가 CSS·원본 전체를 매번 읽던 것 → 버전·파일 수만, 기록이 원본을 읽던 것 → 파일 이름만, 변환 결과 3MB 상한, 깊은 @media는 400 안내(도우미 장애 아님), 공개 응답의 CSRF 토큰 쿠키 → 공개 읽기 전용 보안 체인(쓰기는 CSRF 확인), 오래된 버전 정리, 숫자 형식
- [x] 기존 백엔드 소스·빌드 설정·공개 페이지 조회 위험 1차 점검 → [백엔드 초기 점검](backend-audit.md)
- [ ] 백엔드 인증 주체·초안/게시/삭제 상태·권한 계약을 더 강한 모델로 독립 검토

## 기존 컴포넌트 점검 (2026-09-21, 재구축 전 125개 패키지 기준 — 기록용)

- [x] React 파일 삭제가 의도된 것인지 원인과 변경 이력 확인 → 삭제된 적 없음(위 '완료한 확인' 참고, 2026-10-01)
- [x] iCloud 의존성의 dataless 상태 확인, 임시 로컬 환경에서 테스트 실행
- [x] 임시 로컬 환경 Vue 빌드·타입 검사·전체 309개 테스트 통과 → [1차 점검](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/vue-audit.md)
- [x] 후속 Checkbox·패키지 단독 실행성 검증: 전체 310개 테스트 통과, 타입 검사·빌드 성공 → [1차 점검](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/vue-audit.md)
- [x] 로컬 이전 후 원래 pnpm 잠금 버전으로 재검증 → 로컬 `pnpm install` 상태에서 재구축 Vue 패키지 테스트 341개·빌드 통과(2026-09-30). `--frozen-lockfile` 단독 재설치는 하지 않음
- [x] [Vue 구현·export·개별 테스트 파일 목록](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/vue-inventory.md) 작성
- [x] ~~Vue 문서·CLI 대응과 실제 화면 검증~~ → 9/22 재구축으로 대상 변경. 문서는 아래 '재구축' 섹션의 docs 정리 항목으로 통합, Vue CLI는 2026-10-01 제거
- [x] Vue CLI 빌드 및 임시 프로젝트 `init --yes` 생성 검증 → `hanui.json`, Tailwind v3 preset, `variables.css`, `lib/utils.ts` 생성 확인; 자동 의존성 설치 완료 여부는 환경 서비스 오류로 미확인
- [x] Button·Input·Select·Checkbox·Modal·Table부터 [체크리스트](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/component-checklist.md)로 1차 점검 → [Vue 점검 결과](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/vue-audit.md)
- [x] Checkbox의 native form 참여·속성 전달 후속 검증 및 패키지 단독 테스트/빌드 재검증 → 310개 테스트 통과
- [x] FormField·Input·Select의 실제 자동 연결과 상태/오류 메시지 통합 검증 → 311개 테스트 통과
- [x] Vue 패키지에 기본 KRDS CSS 변수와 `styles.css` 산출 경로 추가 → 전체 CLI 토큰과의 통합은 미완료
- [x] CLI `variables.css`·Tailwind 프리셋과 Vue 패키지 토큰의 역할 차이 기록 → 패키지는 baseline CSS, CLI는 전체 Tailwind 통합 담당
- [x] KRDS 공식 제공 킷과 기존 HANUI의 차이·보완 가치 확인 → KRDS 리소스를 그대로 쓰고 Vue는 동작·접근성만 담당하는 방식으로 결론(2026-09-22 재구축). 원본 결함 목록은 [KRDS 소스 점검](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/krds-source-audit.md)
- [x] KRDS 공식 저장소 구조·HTML/CSS/JS·토큰·라이선스 안내 1차 확인 → [KRDS 소스 점검](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/krds-source-audit.md)
- [x] KRDS Button 기준표 작성 → [Button 기준표](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/krds-button-baseline.md)
- [x] Button 중앙 CSS/API 전환 및 기존 API 호환 별칭 유지
- [x] Input·FormField·Select 중앙 CSS/API 전환 및 기존 접근성 테스트 통과
- [x] Vue 패키지 전체 검증: 37개 테스트 파일·312개 테스트, 타입 검사, 빌드 통과
- [x] Vue Storybook에 Button·Input·FormField·Select의 상태별 검증 화면 추가
- [x] ~~Button·Input·FormField·Select의 실제 브라우저 화면·고대비·스크린리더 독립 검토~~ → 9/22 재구축 전 패키지 대상. 재구축 후 브라우저·고대비는 컴포넌트별로 확인 완료, 스크린리더는 아래 통합 항목으로

## 2026-09-22 · Vue 패키지 재구축 (KRDS 리소스 그대로 사용)

방향 변경: 기존 125개 Tailwind/cva 기반 Vue 컴포넌트를 버리고, KRDS HTML ComponentKit의 CSS·토큰·아이콘을 그대로 쓰는 얇은 Vue 래퍼로 새로 만든다. 운영·업데이트 편의가 이유다. 2026-09-21의 "Button·Input·FormField·Select 중앙 CSS 전환" 기록은 다른 환경(`/Users/mia/...`)에서 미커밋 상태였고 현재 저장소에는 없다.

- [x] `reference/krds-uiux` 재클론 확인 (v1.1.0, `d6bb184`)
- [x] `packages/vue/vendor/krds-uiux/`에 `resources/`·`tokens/` 복사, `VERSION.md`로 버전·업데이트 절차 기록. 원본과 바이트 동일 확인
- [x] 기존 `src/` 전부 제거. cva·clsx·tailwind-merge·lucide 의존성 제거, `sass-embedded` 추가
- [x] SCSS 진입점 `src/styles/index.scss`: vendor `output.scss` 구성을 재현 (vendor `common.scss`의 토큰 CSS `@import` 상대경로가 Vite에서 깨지므로 직접 import). `$url !default`를 덮어써 아이콘 350개를 빌드 시 data URI로 인라인 → `dist/vue.css` 단일 파일 (gzip 101KB)
- [x] Button 재작성: `variant`(primary/secondary/tertiary/text/link, 기본 primary), `size`(xsmall~xlarge, 기본 large), `icon`/`border`/`label`(sr-only), `pure`/`basic`, `disabled`/`loading`, `href` 링크 분기. JS 동작·접근성만 Vue가 담당, 스타일은 KRDS 클래스 그대로. loading 스피너만 hanui 확장 (`src/styles/_button.scss`)
- [x] 검증: 테스트 30개 통과, `vue-tsc` 통과, `eslint` 통과, `vite build` 성공. 실제 브라우저(Chromium) 렌더링으로 계층·크기·disabled·아이콘·고대비 모드 확인
- [x] Storybook 10 (`@storybook/vue3-vite` + addon-docs + addon-a11y) 설치. `pnpm storybook` / `pnpm build-storybook`. 툴바에 KRDS Light/High Contrast 모드 스위치(`data-krds-mode`), a11y 위반 시 스토리 실패 처리
- [x] Button 스토리 9종 (Default·Hierarchy·Sizes·WithIcon·IconOnly·Disabled·Loading·AsLink·HighContrast). 빌드·브라우저 렌더링·a11y 패널(위반 0) 확인
- [ ] **스크린리더 실기기 검토 (전 컴포넌트)** — NVDA(Windows)·VoiceOver(macOS/iOS)로 21개 컴포넌트와 CMS 조립 화면 확인. 키보드는 컴포넌트별 브라우저 확인 완료
- [ ] 아이콘 data URI 인라인 vs 파일 분리 배포 결정 (현재 인라인)
- [x] Button에서 hanui 확장(loading 스피너, `src/styles/_button.scss`) 제거 → `vue.css`는 KRDS 원본 100%. 테스트 27개 통과
- [x] FormField(`.form-group` / label / `.form-conts.is-*` / `.form-hint*`, id·aria-describedby provide) + Input(`input.krds-input`, v-model, size 4종, 비밀번호 보기·내용 삭제 버튼 → KRDS `.btn-ico-wrap`) 완료. 테스트 57개(누적)·typecheck·lint·빌드 통과, Storybook 스토리 7종, 브라우저로 상태 3종·아이콘 버튼 확인
- [x] Textarea(`.textarea-wrap > textarea.krds-input + .textarea-count`, maxlength 시 글자수 카운트, FormField 연결) 완료. 테스트 69개(누적), 스토리 5종, 브라우저로 에러 상태 카운트 색 확인
- [x] Select(네이티브 `select.krds-form-select` + `sort` 변형, size 3종, `.completed`/`.is-error`, options prop 또는 슬롯, FormField 연결) 완료. 테스트 87개(누적), 스토리 5종, 브라우저 확인. 단독 사용 시 aria-label 필요(title만은 axe 경고)
- [x] Table(`.krds-table-wrap > table.tbl.col.data`, caption 필수·sr-only, columns/rows + `#cell-{key}`/`#head-{key}` 슬롯, `rowHeader` 열은 `th scope="row"`, 빈 상태 colspan, 원본 마크업 default 슬롯, `scroll`/`mob-scroll` 시 `role="region" tabindex="0"` + caption으로 이름) 완료. 테스트 109개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 6종, 브라우저로 기본·스크롤(Tab 포커스·방향키 스크롤)·고대비 확인. 기본 래퍼는 모바일에서도 가로 스크롤되지만 PC 불필요 탭 정지를 피하려 region/tabindex는 scroll·mobScroll일 때만 붙임
- [x] Pagination(`nav.krds-pagination` + `.page-navi.prev/next` · `.page-links` · `.link-dot`, 첫·마지막 고정 + siblingCount 범위, 한 칸 간격은 생략 대신 페이지 표시, `getHref` 시 `<a href>`/없으면 `<button>`+v-model, 비활성 이전·다음은 원본대로 span, 현재 페이지 sr-only "현재페이지", 끝에 닿아 이전·다음이 사라지면 현재 페이지로 초점 이동, totalPages 0·NaN·소수·범위 밖 현재 페이지 보정) 완료. 테스트 137개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 7종, 브라우저로 기본·Enter 키 이동 후 초점·고대비 확인. 현재 페이지는 aria-current 없이 KRDS 원본 텍스트만 사용 (중복 낭독 방지)
- [x] Badge(`span.krds-badge` + `outline-*`/`bg-*`/`bg-light-*` × 9색, size 3종, 숫자형 `.number`(max 초과 "999+"), 점형 `.dot`, sr-only `label`을 내용 앞에 둠 → "읽지 않은 알림 5", label 없는 dot 개발 경고) 완료. 테스트 160개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 7종, 브라우저로 27개 조합·숫자·점·고대비 확인. KRDS 원본 outline 테두리 결함 발견 → [KRDS 소스 점검](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/krds-source-audit.md)
- [x] Modal(`section.krds-modal.fade` + `.modal-dialog.modal-{sm|md|lg}` · header/conts/`.modal-btn.btn-wrap`/`.btn-close` · `.modal-back`, `data-type` full/bottom-sheet, v-model:open, body Teleport) 완료. KRDS 동작(shown→in 전환·350ms 뒤 shown 제거·첫 초점·배경 클릭 시 첫 요소 초점·스크롤 본문 tabindex·중첩 z-index 1010+n·중첩 시 dim 생략·열었던 요소로 초점 복귀) 재현 + 원본 결함 보완(Esc 항상 동작, Tab마다 초점 대상 재계산, 바깥 전체 inert, body 스크롤 직접 잠금, aria-modal). 개발 중 발견·수정: 먼저 열린 모달이 닫혀 있던 다른 모달을 inert로 만들어 중첩 모달에 초점이 안 들어가던 문제, 실제 브라우저에서 transition 때문에 첫 초점이 무시되던 문제(jsdom에서는 재현 안 됨). 테스트 192개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 6종, 브라우저로 키보드 열기·첫 초점·Tab/Shift+Tab 순환·Esc 복귀·중첩·긴 본문 키보드 스크롤·고대비 확인. Storybook 모드 스위치를 `<html>`에도 적용하도록 수정(Teleport 요소 고대비 반영). → [KRDS 소스 점검](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/krds-source-audit.md)
- [x] FileUpload(`.krds-file-upload.line` + file-head / `.file-upload(.active)` / file-list · total · upload-list · `li.is-error` · `.file-hint-invalid` · 전체 파일 삭제, v-model 항목 목록) 완료. KRDS JS가 미완성("drag 임시")이라 선택·드롭 추가, accept(확장자·MIME·와일드카드)·maxSize 오류를 목록에 KRDS 방식으로 표시, maxFiles 초과는 추가하지 않고 reject 이벤트, 상태별 표시(업로드 중 스피너 / 완료 아이콘+삭제 / 대기 삭제), 삭제 후 다음 항목→파일선택 버튼으로 초점 이동, 추가·삭제·오류를 aria-live로 알림, `#actions` 슬롯(다운로드·바로보기, `.m-column`)을 Vue가 채움. 실제 업로드는 앱이 `add` 이벤트에서 처리하고 status를 바꾼다. 원본 `<label><button>` 중첩은 HTML 규칙 위반이라 제외. 테스트 226개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 6종, 브라우저로 실제 DataTransfer 드롭·업로드 중→완료·용량 오류·키보드 삭제 초점·고대비 확인. OS 파일 선택 창은 자동화 도구 파일 접근 제한으로 미확인
- [x] Breadcrumb(`nav.krds-breadcrumb-wrap[aria-label="현재 경로"] > ol.breadcrumb > li(.home) > a.txt|span.txt`, items prop, 마지막 항목 `aria-current="page"` 보완, `#item` 슬롯으로 RouterLink 사용 가능) 완료. 테스트 233개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 3종, 브라우저로 PC·모바일 폭(홈 > … > 현재)·고대비·포커스 확인. KRDS 원본 모바일 숨김 링크 초점 문제 기록 → [KRDS 소스 점검](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/krds-source-audit.md)
- [x] SkipLink(`div#krds-skip-link > a`, 기본 "본문 바로가기" → `#main-content`, links로 여러 개) 완료. 원본 `href="#id"`만으로는 해시 라우터에서 라우트가 바뀌고 main 등으로 초점이 안 옮겨지는 문제 → 클릭 시 대상에 직접 초점(필요 시 tabindex="-1"), 대상 없으면 기본 동작 유지+개발 경고. KRDS CSS가 id 선택자라 레이아웃에 하나만 둔다. 테스트 240개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 2종, 브라우저로 Tab 시 상단 표시·Enter 후 main 초점·해시 불변 확인
- [x] Masthead(`#krds-masthead` 공식 누리집 표시, 순수 마크업) 완료. 테스트 3개, 스토리 2종, 브라우저 확인
- [x] Header 1단계 — DropMenu(`.krds-drop-wrap`: 토글·aria-expanded/controls·하나만 열림·Esc 닫고 버튼 초점·바깥 클릭/초점 이탈 닫기·넘침 시 drop-left/right·항목 선택 시 닫고 초점 복귀·active + sr-only "선택됨"·초점 항목 z-index 상향) + Header 뼈대(`header#krds-header > .header-in > .header-container > .inner`, utility/actions/menu/mobile 슬롯, 로고 href·기관명·이미지 교체, `#wrap`·`#container`가 있을 때 KRDS 스크롤 숨김/표시) 완료. 테스트 266개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 DropMenu 4종·Header 2종, 브라우저로 PC·모바일 폭·드롭다운 키보드(Enter 열기·Tab 이동·Esc 복귀)·포커스 링 가림 수정·스크롤 숨김/표시·고대비 로고 확인
- [x] Header 2단계 — MainMenu PC(`nav.krds-main-menu > .inner > ul.gnb-menu`, 1depth 링크형/드롭다운형·`.selected`, 2depth 목록+3depth(`data-has-submenu`)·설명형(`type-description`)·단일 목록(`single-list`)·`between`·바로가기 링크·banner 슬롯) 완료. KRDS 동작(토글·aria-expanded/controls/haspopup·`.gnb-backdrop`·body `is-gnb-web`/`hasScrollY`·2depth 첫 항목 기본 선택·활성 목록 높이로 min-height·바깥 클릭/Esc/Tab 이탈 닫기·방향키 이동) + 보완(Home/End 같은 단계, Esc 후 1depth 초점 복귀, nav에 "메인 메뉴" 이름). 테스트 287개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 2종(공공기관 메뉴 예), 브라우저로 목록형·설명형·단일 목록·키보드(Enter 열기·Tab·방향키·Enter 선택·Esc 복귀)·배경/body 복원·고대비 확인
- [x] Header 3단계 — MobileMenu(`#mobile-nav.krds-main-menu-mobile > .gnb-wrap`, 기본형 왼쪽 탭, gnb-header 슬롯(utils·login·service·search)·gnb-bottom 슬롯, 1~4depth 노드 데이터) 완료. KRDS 동작(슬라이드 열기·is-backdrop·body.is-gnb-mobile·탭 클릭 시 목록 스크롤·스크롤 위치로 탭 활성·활성 목록에서 시작·3depth 펼치기·4depth 패널·배경 클릭 시 메뉴로 초점·PC 폭이면 닫기·닫으면 여는 버튼 초점) + 보완 9건(→ KRDS 소스 점검). 공용 `composables/focusWhenReady` 추가(visibility 전환 중 초점 재시도). 브라우저 확인 중 발견·수정: 열 때 초점이 body에 남던 문제, 탭 키보드 이동 시 초점이 부드러운 스크롤을 끊던 문제. 테스트 310개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 2종, 브라우저(390px)로 열기 초점·Shift+Tab 순환·탭 Home/↓ 스크롤·3depth·4depth 초점·Esc 단계별 닫기·버튼 초점 복귀·inert/스크롤 복원·고대비·PC 폭 자동 닫기 확인
- [x] Footer + Identifier(`footer#krds-footer` — foot-quick 슬롯 · f-logo(기관 로고 교체) · f-info 주소·연락처 · f-link 바로가기(외부 새 창)·SNS 5종 · f-btm 정책 링크(.point)·저작권 · `.krds-identifier` 별도 컴포넌트) 완료. 순수 마크업, 장식 아이콘 aria-hidden·새 창 rel 보완. 테스트 323개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 Footer 2종·Identifier 2종, 브라우저로 PC·모바일·고대비 확인
- [x] SideNavigation(`nav.krds-side-navigation > h2.lnb-tit + ul.lnb-list`, 2depth 펼침 버튼/링크, 3depth 링크/팝업(`.lnb-submenu-lv2` + `.lnb-btn-tit`) + 4depth, 현재 페이지 `.selected`+aria-current, 현재 위치 2depth 펼친 채 시작) 완료. 원본 menu 역할 제거(→ KRDS 소스 점검), 팝업 초점 강제 이동 제거, Esc 닫기. 테스트 337개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 2종, 브라우저로 팝업 열기 초점·Esc 복귀·Tab 이탈 시 닫힘+초점 유지·고대비 확인
- [x] KRDS CSS 결함 보완 방식 결정(→ decisions.md 2026-09-30): `src/styles/_hanui-fixes.scss`를 KRDS 다음에 적용. ① 개인정보처리방침 `.point` 굵게+primary(고대비 토큰 포함) ② Breadcrumb 모바일 숨김 항목 `:focus-within` 시 표시. 빌드 산출물 포함 확인, 브라우저로 Footer 강조(대비 약 6:1)·Breadcrumb 390px Tab 표시/복귀 확인
- [ ] 선택: 모바일 상단 탭형(`type-header-tab`) 변형, 글자 크기 조절(`krds-resize`) — 필요 시
- [x] Spinner(`div.krds-spinner[role=status]`, label sr-only, 화면 문구 있으면 sr-only 생략, `.form-spinner` 조합 예) 완료. 테스트 341개(누적)·typecheck·lint·빌드·Storybook 빌드 통과, 스토리 4종, 브라우저로 입력창 안·고대비 확인
- [x] 최소 CMS 컴포넌트 (KRDS 원본만, 순서대로): ~~Input → FormField → Textarea → Select → Table → Pagination → Badge → Modal → FileUpload → Breadcrumb → SkipLink → Masthead → Header(주메뉴·모바일메뉴) → Footer → SideNavigation → Spinner~~ **완료 (2026-09-30)** — 추가로 DropMenu·Identifier·MainMenu·MobileMenu 포함, 총 21개 컴포넌트·테스트 341개
- [ ] Vue 문서 사이트·registry를 `@hanui/vue` 새 API 기준으로 재정리 (현재 25개 docs 페이지의 `vueCode`는 구 API). Vue CLI는 제거되었으므로 CLI 대응은 제외 — CMS 화면 조립 후 진행

### KRDS 55종 채우기 (2026-11-30 시작)

KRDS 공식 사이트가 정의한 컴포넌트는 **55종(12개 분류)** 이고, HTML 킷(`reference/krds-uiux`)에 원본이 있는 것은 **43종**이다. 우선순위는 `hanui-cms`가 라이브러리에 없어서 **직접 구현해 쓰고 있던 것**부터다(측정: 체크박스 9곳, 라디오 9곳, `<details>` 3곳, 날짜 2곳, 탭 1곳).

- [x] Checkbox·Radio·CheckArea (2026-11-30, hanui `0ac7a0d`): `.krds-form-check` + medium/large, 불리언·배열 v-model, `description`, `chip` 변형. CheckArea는 `legend`가 있으면 실제 `<fieldset>`+`<legend>` — **원본엔 `div.fieldset`만 있고 실제 fieldset은 0건**(→ [KRDS 소스 점검](https://github.com/hanui-io/hanui-io/blob/main/docs/project-notes/krds-source-audit.md))
- [x] Tab (2026-11-30, hanui `9cc3e47`): 원본 접근성 결함 6건 보완(role 위치, sr-only 우회 제거, 방향키 4개+순환, roving tabindex, `.layer` 의존 제거, aria-controls 위치). 테스트 23개, Vue 패키지 누적 **426개 통과(27파일)**, `vue-tsc` 통과, 생성물 자동 반영(registry 27 / vue-api 27 / vue-only 4), `/components/tab` 200. 슬러그는 React `Tabs`와 구분해 `tab`
- [ ] date_input — 다음 차례 (CMS 2곳)
- [ ] disclosure + accordion (CMS가 `<details>`를 3곳에서 쓴다)
- [ ] tag / link / text_list / step_indicator
- [ ] 남은 32종 중 **원본이 없는 12종**(모바일 8, 콘텐츠 2, 이미지, 플로팅)은 접근 방식을 따로 정해야 한다 — 미결정

## 방향 확인 후 진행할 작업

- [ ] Vue 집중 범위와 React 유지 범위 확정
- [x] Vue CMS 구성·배포 방식 결정 → decisions.md 2026-09-30 (공개 Nuxt SSR / 관리자 Vite SPA / hanui-cms 모노레포)
- [ ] 게시판 목록 → 상세 → 등록·수정 흐름의 작은 검증 구현 — 진행 중
  - [x] 공개 쪽 목록·상세 (2026-10-01, hanui-cms `dea637e`): Nuxt SSR 공개 앱 + 공통 레이아웃(SkipLink·Masthead·Header·MainMenu·MobileMenu·Breadcrumb·SideNavigation·Footer) + P01 홈(최근 공지)·P05 목록·검색·P06 상세·P10 오류. 데이터는 mock API. 패키지 테스트 20개·타입 검사·Nuxt 타입 검사·운영 빌드 통과
  - [x] SSR 확인: 컴포넌트 라이브러리 수정 없이 서버 렌더링 동작. 서버 HTML에 문서 제목·OG 태그·목록·현재 위치(글 제목 포함) 포함, 없는 글·게시판 404, 운영 Node 서버(`.output`)에서도 동일. 브라우저(Playwright)로 하이드레이션 경고 0건, 본문 바로가기·주메뉴 키보드·모바일 전체메뉴(390px)·검색어 유지 목록 복귀 확인
  - 발견·수정: 글 상세 Breadcrumb 하이드레이션 불일치(레이아웃이 페이지 데이터보다 먼저 서버 렌더링) → 라우트 미들웨어에서 글을 먼저 조회. 링크 패키지 CSS 403(Vite fs.allow), vue-router 4/5 중복·vue-tsc 2 비호환 정리
  - [x] 관리자 앱 뼈대 (2026-10-01, hanui-cms `63b0ec4`): Vite SPA `apps/admin`(포트 3400). 그누보드식 레이아웃(상단 바 + 왼쪽 관리 메뉴), M01 로그인(검증·실패 안내·redirect 복귀), M02 대시보드(최근 글), 게시판관리 목록·추가·수정(주소·이름·목록 수·분류, 서버와 같은 검증 규칙, 중복 주소 409), 역할별 메뉴·라우터 접근 제어(담당자는 게시판 설정·메뉴·환경설정·계정 불가 → 권한 없음 화면), 처리 결과 안내(role=status). 관리자 mock API(로그인·me·게시판 CRUD·최근 글, 서버 쪽 역할 검사). 테스트 37개(api 14·site-config 13·views 3·admin 7)·타입 검사·빌드 통과, 브라우저로 로그인 흐름·게시판 추가/수정/중복/권한·담당자 화면 확인
  - mock 인증은 sessionStorage 토큰 — 실제 백엔드는 HttpOnly 세션 쿠키로 대체(G04)
  - [x] 게시글관리 A1 (2026-10-01, hanui-cms `0b88ff5`): M03 목록(게시판·상태·검색어 필터를 주소에 유지, 상단고정·"미게시 변경 있음" 표시), M04 작성·수정(게시판·분류·제목·상단고정·제한 편집기), M06 미리보기(공개 화면과 같은 NoticeDetailView). 상태 모델 초안/게시/게시 중단/휴지통 — 편집본과 공개본 분리, 게시 후 수정은 "변경 내용 게시" 전까지 공개본 유지, 휴지통 복원은 초안으로. `version` 낙관적 잠금(409 → "최신 내용 불러오기"). 초안은 제목만, 게시는 본문까지 필수(서버·화면 같은 규칙). 공개 목록 1쪽 맨 위에 상단고정 글 "공지" 배지
    - 편집기: Tiptap — 소제목(h2·h3)·굵게·목록·링크만 허용. `role=textbox`·`aria-multiline`·라벨 연결, 도구 모음 `role=toolbar`·roving tabindex·`aria-pressed`, 링크는 http(s)·사이트 경로·mailto·tel만(`javascript:` 차단 확인)
    - 브라우저 확인: 빈 게시 시 오류 요약 초점·본문 오류 링크 → 편집기 초점, 작성 → 초안 저장(#32) → 미리보기 → 게시 → 공개 목록 맨 위 "공지" 표시, 콘솔 오류·하이드레이션 경고 0건. 테스트 42개·타입 검사 5개 패키지·관리자 빌드 통과
    - 발견·수정: 미리보기 화면 h1 중복 → NoticeDetailView에 `titleTag`·`listLabel` 추가(미리보기는 h2). 편집 화면 번들 125KB(gzip, Tiptap) — 편집 화면 지연 로딩 청크에만 포함
  - [x] 게시글관리 A2 (2026-10-01, hanui-cms `8232c66`): 첨부·본문 이미지·단순 표·게시 전 본문 검사·휴지통(M08)
    - 파일 정책(`file-policy.ts`, 화면·서버 공용): PNG/JPG/WebP, PDF/HWP/HWPX/DOCX/XLSX, 20MB, 글당 첨부 10개. 첨부는 고르는 즉시 업로드(업로드 중 저장·게시 막음), 첨부도 편집본·공개본 분리
    - 파일 공개 규칙(mock): 게시 중인 공개본이 쓰는 파일(첨부·본문 이미지)만 방문자에게 열림, 그 밖은 404. 관리자는 로그인 때 받은 HttpOnly mock 쿠키로 열람(실제 백엔드는 세션 쿠키) — 로그아웃 때 쿠키 삭제
    - 편집기: 이미지(업로드 + 대체텍스트 필수, 선택한 이미지의 대체텍스트 수정), 표(행·열 수, 제목 셀 첫 행/첫 열/둘 다, 표 편집 도구 모음: 행·열 추가·삭제, 제목 셀 켜고 끄기, 표 삭제). 표 안 Tab은 다음 셀·마지막 셀에서 편집기 밖으로(행 자동 추가 없음), Esc는 도구 모음으로(키보드 갇힘 방지)
    - 게시 전 본문 검사(`content-check.ts`, 화면·서버 공용, 편집기 JSON 기준): 고칠 항목(게시 차단) — 대체텍스트 없음·파일 이름·"사진" 같은 일반어, 외부 이미지, 제목 셀 없는 표·빈 제목 셀, 빈 제목, 본문 제목 없이 먼저 나온 소제목, "여기·클릭" 같은 링크 문구 / 권고 — 150자 넘는 대체텍스트, 주소 그대로인 링크 문구. 오류 요약·검사 패널 항목을 누르면 편집기에서 해당 위치로 이동. 서버도 게시 때 다시 검사(400 + issues)
    - 공개 화면: 표 제목 셀에 scope(첫 행 col, 그 밖 row), 편집기 너비 지정 제거, 앞뒤 빈 문단 제거, 본문 이미지·번호 목록·링크 스타일
    - M08 휴지통(`/trash`, 사이트맵대로 왼쪽 메뉴 최상위): 게시판·제목 검색, 초안으로 복원(복원 후 다음 복원 버튼 또는 제목으로 초점). 게시글 목록의 상태 필터에서 휴지통 제외. 영구 삭제 UI는 범위 제외(sitemap §3)
    - 브라우저 확인(Playwright MCP, 담당자 계정): 이미지 대체텍스트 없음·파일 이름·"사진" 차단, 업로드한 비공개 이미지가 관리자 화면에 표시, 표 삽입(첫 행·첫 열)·Tab 셀 이동·Esc → 도구 모음, exe 첨부 거부·PDF 업로드 완료, 검사 패널, 빈 제목 셀 있는 표로 게시 시 저장하지 않고 오류 요약 → 항목 링크로 표 안 커서 이동, 고친 뒤 게시 → 공개 HTML(scope·대체텍스트·첨부 다운로드)·쿠키 없이 이미지 200, 게시 중단 후 이미지·상세 404, 휴지통 이동 → M08 복원 → 초안·공개 404. curl로 업로드 형식 거부·모르는 첨부 id 거부·서버 게시 검사 확인. 테스트 55개·타입 검사 5개 패키지·관리자 빌드 통과
    - 발견·수정: 이미지 대화상자를 다시 열면 이전에 고른 파일이 input에 남아 보이지만 상태는 비어 "파일을 선택하세요"가 뜨고, 같은 파일을 다시 골라도 change가 일어나지 않던 문제 → 열 때 input 비움
    - 남은 것: 표 제목(caption) 입력 미지원 — 표 앞 문단으로 설명하도록 안내 필요, 검토. 파일 형식은 확장자만 확인(실제 백엔드는 파일 시그니처 확인). 파일 관리 화면(사용처 조회·미사용 파일 제거)은 별도 작업. 편집 화면 번들 148KB(gzip, 지연 로딩). 실제 화면낭독기 검토 전
  - [x] 내용관리(고정 페이지, M05·P02~P04·P08·P09) (2026-10-02, hanui-cms `864749c`)
    - 페이지는 개발자가 납품 때 구성(주소·템플릿·보호 여부 고정), 담당자는 템플릿이 허용한 칸만 편집. 템플릿 3종(`page-templates.ts`, 화면·서버 공용): 일반(제목·본문 필수), 오시는 길(주소 필수·대표전화·지도 링크 + 교통 안내 본문, 지도 연동 없이 외부 링크 — sitemap 문서대로), 사업 목록(소개 문구 + 게시 중인 하위 사업 자동 목록)
    - 상태·리비전·충돌·게시 전 검사·첨부 규칙은 게시글과 같음. 보호 페이지는 게시 중단·휴지통 버튼 없이 이유 안내, 서버도 409로 거부. 템플릿에 없는 칸은 서버가 버림
    - mock 구성: 기관 소개·오시는 길·사업 목록·개인정보처리방침·저작권 정책(보호), 창업 지원·주민 교육(게시)·지난 사업 안내(초안). 공개 API `/api/public/pages?path=`
    - 공개 앱: 고정 페이지 catch-all + 라우트 미들웨어(page.global)에서 게시본 선조회(없거나 비공개 404), 현재 위치는 메뉴 경로 + 메뉴에 없는 페이지·하위 사업은 제목 덧붙임. P09 사이트맵(메뉴 + 이용 안내). 공용 `PageView`(관리자 미리보기 공유), 첨부 목록 `AttachmentList`로 분리
    - 관리자: M05 페이지 목록(구성 순서·들여쓰기·보호 표시), 페이지 편집, 미리보기. 휴지통에 종류(게시글·페이지) 선택 추가. 게시글 편집의 첨부·검사 패널을 공용 부품(`useAttachments`, `AttachmentField`, `ContentCheckPanel`)으로 분리하고 편집 화면 공통 스타일을 admin.css로 이동
    - 확인: curl로 공개 8개 주소(200·404·현재 위치·문서 제목) 서버 HTML, 보호 페이지 휴지통 거부·템플릿 칸 형식 검증. 브라우저(Playwright MCP, 담당자): 페이지 목록, 오시는 길 주소 비움·전화 형식 오류 → 오류 요약·초점, 수정 게시 → 공개 화면 반영(tel 링크·새 창 지도 링크), 하위 사업 휴지통 → 공개 404·사업 목록에서 빠짐 → 휴지통(페이지)에서 복원 → 초안(비공개), 미리보기, 게시글 편집 회귀. 스크린샷(오시는 길·사이트맵), 하이드레이션 경고 0건. 테스트 61개·타입 검사 5개 패키지·관리자 빌드 통과
    - 발견·수정: mock 서버가 규칙 파일 간 확장자 없는 값 import를 못 풀어 기동 실패 → 규칙 파일끼리 값 import 금지, 게시글과 같은 기준인지 테스트로 고정. 받침에 맞춘 조사("주소를", "본문을")
    - 남은 것: 푸터 주소·대표전화는 아직 사이트 설정(sample) 값 — 오시는 길과 연결은 환경설정에서. 새 페이지를 메뉴에 노출하는 것은 메뉴설정. 홈(P01) 관리 콘텐츠 미구현
  - [x] 메뉴설정(M10, 기관 관리자) (2026-10-02, hanui-cms `8a4598e`)
    - 범위: 분류(1단계)는 납품 구성 고정(추가·삭제는 서버도 거부), 분류·항목 이름·순서·표시 변경, 이미 있는 게시판·페이지를 항목으로 연결/빼기(새 게시판을 공개 메뉴에 노출). 외부 링크·분류 추가는 개발 작업
    - 공개 메뉴 API(`/api/public/menu`): 숨긴 분류·항목, 게시 중이 아닌 페이지·없는 게시판을 가리키는 항목, 빈 분류를 뺀다(F10 "미게시 페이지 메뉴는 방문자에게 숨김"). 공개 앱은 미들웨어(00.site.global)에서 렌더링 전에 받고 실패하면 기본 메뉴로 그린다 — 주메뉴·전체메뉴·사이드 메뉴·현재 위치·사이트맵이 모두 따라 바뀜
    - 관리자 화면: 순서는 위로·아래로 버튼(키보드), 옮긴 뒤 같은 버튼(끝에 닿으면 반대 버튼)으로 초점·결과 알림, 빼기 후 다음 항목 초점, 추가 후 새 항목 이름 칸 초점. 항목마다 연결 대상과 숨겨지는 이유(초안·게시 중단·휴지통·없음)를 도움말로 연결. "방문자에게 보이는 메뉴" 저장 전 미리보기. 검증(`menu-validation.ts`, 이름 필수·20자, 서버는 대상 존재·중복도 확인), 낙관적 잠금 409, 이탈 확인
    - 확인: curl로 공개 메뉴·담당자 403. 브라우저(Playwright MCP, 관리자): 초안 페이지 추가(숨겨짐 안내·미리보기에서 빠짐), 게시 페이지 추가, 자료실 위로(초점·알림), 분류 이름 변경, 오시는 길 숨김, 빈 이름 저장 → 오류 요약·초점, 저장 → 공개 주메뉴·모바일 메뉴·사이트맵·현재 위치 반영, 하이드레이션 경고 0건. 테스트 65개·타입 검사 5개 패키지·관리자 빌드 통과
    - 발견·수정: 상위 페이지(/business)와 하위 페이지(/business/startup)가 같은 단계 메뉴에 나란히 있으면 앞 항목이 선택되어 현재 위치·사이드 메뉴가 "사업 목록"을 가리킴 → findTrail이 같은 깊이에서 더 구체적인 경로를 고르도록 수정(테스트 추가)
    - 남은 것: 메뉴 순서 변경을 끌어 놓기로도 할지는 사용 확인 뒤 판단. 메뉴는 공개 앱이 요청마다 받는다(캐시 없음) — 실제 백엔드에서 캐시·무효화 정책 필요
  - [x] 사이트 설정(M09, 기관 관리자) (2026-10-02, hanui-cms `fb9e7b1`)
    - 편집: 기관명(로고 대체텍스트·문서 제목), 로고 이미지(업로드·빼기 → KRDS 기본 로고), 주소, 대표전화, 운영시간 안내, 팩스, 저작권 문구, 운영기관 식별 문구, SNS 링크(5종 중 선택, https만, 5개까지). 푸터 바로가기·정책 링크(개인정보처리방침 강조)는 납품 구성 값으로 유지
    - 검증 `settings-validation.ts`(화면·서버 공용), 낙관적 잠금 409, 이탈 확인. 오시는 길 페이지의 주소·대표전화와 다르면 안내(막지 않음)
    - 공개: `/api/public/site`, 미들웨어 00.site.global이 메뉴와 함께 렌더링 전에 받음(실패 시 납품 기본값). 머리글·바닥글 로고, 바닥글 주소·연락처·SNS·저작권, 운영기관 식별자 반영. 로고 파일은 공개 파일로 취급
    - 확인: curl로 공개 기관 정보·담당자 403·서버 검증(빈 기관명·전화 형식·http SNS·없는 로고 id). 브라우저(관리자): 오시는 길과 다른 주소 안내, 오류 요약 → 칸 초점, SNS 추가 시 종류 칸 초점, 로고 업로드 미리보기·알림, 저장 → 공개 홈 서버 HTML의 로고(대체텍스트=기관명)·바닥글·SNS(새 창·sr-only 이름)·식별 문구, 쿠키 없이 로고 200, 스크린샷, 하이드레이션 경고 0건. 테스트 68개·타입 검사 5개 패키지·관리자 빌드 통과
    - 발견·수정: 운영기관 식별자 로고가 라이브러리 기본값("KRDS - Korea Design System")으로 남아 화면낭독기가 엉뚱한 이름을 읽음 → 기관명·로고 전달. 홈 "최근 공지"에 상단고정 글이 두 번 나옴(공개 목록 1쪽 맨 위 고정 글 포함) → 홈은 고정 줄 제외
  - [x] 계정관리(M11)·내 계정(M13) (2026-10-02, hanui-cms `0320708`)
    - 발급(아이디·이름·역할) → 서버가 만든 임시 비밀번호를 한 번만 표시(초점 이동·복사), 첫 로그인 때 변경 강제(라우터는 내 계정으로만, 서버도 다른 API 403). 기존 비밀번호 조회 기능 없음
    - 편집: 이름·역할·사용 여부(사용 중지는 확인 모달, 기존 세션 즉시 차단), 비밀번호 초기화(확인 모달 → 새 임시 비밀번호, 기존 세션 차단). 마지막 활성 기관 관리자 강등·사용 중지, 본인 사용 중지·본인 초기화는 서버 거부(R04). 역할 변경은 요청마다 저장값을 읽어 기존 세션에 바로 반영
    - 비밀번호 규칙(`account-policy.ts`, 화면·서버 공용): 영문·숫자·특수문자 2종류 10자 이상 또는 3종류 8자 이상, 공백·아이디 포함·현재와 같음 금지. 내 계정에서 변경 시 다른 세션 끊고 이 세션은 새 토큰
    - 로그인: 5회 연속 실패 시 10분 잠금(429 안내), 비밀번호가 맞을 때만 사용 중지 안내(403), 불일치는 어느 쪽인지 알리지 않음
    - mock: 비밀번호 scrypt 해시, 토큰 `mock-<id>-<세션 버전>`(초기화·변경·사용 중지 때 버전 올림). 실제 백엔드는 HttpOnly 세션 쿠키·서버 세션 저장소로 같은 규칙 적용(G04)
    - 확인: curl로 발급·중복 아이디·임시 비밀번호 로그인·변경 전 다른 API 403·약한 비밀번호·변경 후 옛 토큰 401·담당자 계정 API 403·사용 중지 후 세션·로그인 거부·마지막 관리자 강등·본인 사용 중지 거부·5회 실패 잠금. 브라우저(Playwright MCP): 빈 발급 오류 요약, 발급 → 임시 비밀번호(초점), 임시 비밀번호 로그인 → 내 계정 강제·다른 화면 차단, 아이디 포함·확인 불일치 오류, 변경 → 홈·다른 화면 이용 가능, 사용 중지된 계정의 열린 화면 → 다음 요청에서 로그인 화면 + "사용이 중지된 계정" 안내, 관리자 본인 화면(사용 여부 비활성·초기화 숨김), 마지막 관리자 강등 거부 안내, 재사용·초기화·사용 중지 확인 모달. 테스트 74개·타입 검사 5개 패키지·관리자 빌드 통과
    - 발견·수정: 세션이 서버에서 끊겨도(401) 관리자 화면이 로그인 화면으로 가지 않고 상태만 지워지던 문제(이전부터) → 이유가 있는 세션 종료는 로그인 화면으로 이동(redirect 유지, 이유 표시). 문구 조사("8자 이상으로"), 사용 중지 계정은 세션 버전보다 먼저 사용 중지 이유 안내
    - 남은 것: 세션 만료로 로그인 화면에 갈 때 편집 중 입력 보존(A04 "입력 복구")은 미구현 — 현재는 이탈 확인만. 로그인 잠금은 계정 단위(없는 아이디는 잠기지 않아 존재 여부가 드러날 수 있음) — 실제 백엔드에서 IP 기준 제한 병행 검토
  - [x] 변경 기록(M12, 기관 관리자 조회 전용) (2026-10-02, hanui-cms `ee470f2`)
    - 기록: 로그인·로그인 실패·잠김·사용 중지 계정 시도·로그아웃, 내 비밀번호 변경, 계정 발급·변경(바뀐 내용: 이름·역할·사용 여부)·비밀번호 초기화, 게시글 작성·저장·게시·게시 중단·휴지통·복원, 페이지 저장·게시·게시 중단·휴지통·복원, 파일 업로드, 게시판 추가·수정, 메뉴·사이트 설정 저장, 권한 없는 요청(403, A05). 각 기록: 시각·수행자·행동·대상·결과(성공·실패·거부)·내용·요청 주소
    - mock은 응답이 끝날 때 한 곳(메서드·경로·결과 → 규칙표)에서 기록하고, 대상 이름은 응답에서 필요한 칸만 꺼냄 — 임시 비밀번호·토큰 미포함(curl로 확인). 조회(GET)는 기록하지 않음. 수정·삭제 API 없음(405)
    - 화면: 분류(로그인·계정·콘텐츠·설정·권한 거부)·수행자·결과·기간(한국 시간) 필터를 주소에 유지, 최신순·페이지 이동, 시작일 > 종료일 오류 안내. 날짜 입력은 라이브러리에 date picker가 없어 기본 날짜 입력을 KRDS 입력 모양으로 사용
    - 확인: curl로 행동별 기록·담당자 조회 403·수정 405·분류/결과 필터·임시 비밀번호 미포함. 브라우저(관리자): 목록·분류 필터·날짜 오류(초점·aria-invalid)·조건 지우기, 스크린샷. 테스트 74개·타입 검사 5개 패키지·관리자 빌드 통과
    - 발견·수정: 조건 지우기 후 날짜 오류 문구가 남음, 도움말·오류 문구 때문에 필터 입력칸 높이가 어긋남 → 오류 초기화, 위쪽 정렬
    - 남은 것: 기록 보관 기간·내보내기(CSV)·실제 백엔드의 변조 방지 저장(추가 전용 테이블 등)은 기관 정책·백엔드 단계에서 결정. 기록 규칙표 자체의 단위 테스트 없음(mock 내부)
    - 실제 백엔드 (2026-10-14): `audit_events` 추가 전용(DB 트리거), 변경과 한 트랜잭션, 조회 필터·페이지, 405, 행동 목록이 audit-labels.ts와 같은지 테스트. 운영 안내 `docs/backend/audit-log.md`. 남은 것: 보관 기간 지난 기록 정리 절차·CSV 내보내기, 게시글·페이지·파일·메뉴·설정 기록은 각 기능 구현 때
- [x] 본문 HTML 원본 전환 + 분할 미리보기 (2026-10-02, hanui-cms `118faa5`) → decisions.md 2026-10-02 "본문은 HTML이 원본"(사용자 확정: 고정 페이지·게시글 모두, 관리자·담당자 모두 소스 편집, KRDS 클래스 기반·style 금지)
  - 허용 목록 정리기 `html-policy.ts`(화면·mock 공용, 파싱은 브라우저 DOMParser·Node linkedom): script·style·iframe·form·svg 등 내용째, style·on* 속성·javascript:/data: 주소 제거, 목록 밖 태그는 벗김, 새 창 링크 rel 보강, 정리 보고서. mock은 저장할 때 정리해 저장·응답
  - 게시 전 검사 `content-check.ts`를 HTML 기준으로 다시 작성: alt 없음·파일 이름·일반어·외부 이미지, 표 th 없음·빈 th(오류)·caption 없음(경고, role=presentation 제외), 본문 h1·단계 건너뜀·빈 제목, 링크 이름 없음·일반어·주소 문구·새 창 안내 없음, id 중복·레이아웃 예약 id(접두어 포함), aria 참조 대상 없음. 위치는 path(요소 경로)+snippet(여는 태그)
  - 편집 화면 `ContentEditor`: 간편 편집(Tiptap, HTML 입출력, SI 구조가 있으면 막고 이유 표시) / HTML 소스(고정폭 textarea, Tab으로 나감, 줄바꿈) / 텍스트 수정(구조 잠금 — 한 글자 덩어리 안 입력·삭제만, Enter·서식·덩어리 넘는 삭제·끌어 놓기 차단, 붙여넣기는 글자만, 이미지 대체텍스트는 별도 입력 목록). 미리보기 나란히/편집만/미리보기만(1023px 이하 위아래), 저장하면 지워지는 HTML 안내와 "정리된 HTML로 바꾸기", 검사 항목 → 현재 방식의 위치(소스 선택·텍스트 강조·간편 편집 커서)+미리보기 강조
  - 공개 출력: class 없는 표만 KRDS 틀·scope 보강, SI 표·요소는 그대로. 본문 기본 스타일은 class 없는 요소에만
  - 계약(openapi)·타입에서 bodyJson 제거, ContentIssue(path·snippet·규칙 목록) 갱신, 계약 테스트에 저장 시 정리 확인 추가
  - 확인: 브라우저(Playwright MCP) — 기관 소개에 SI HTML 붙여넣기 → 간편 편집 차단 이유, 정리 보고서(script·style·on*·javascript:), 미리보기에 KRDS 클래스 유지·style 제거, 검사(h2→h4·alt·th·caption), 항목 → 소스에서 해당 태그 선택, 텍스트 수정에서 클래스 유지·글자 입력·Enter 차단·덩어리 넘는 삭제 차단·대체텍스트 수정, 저장 → 서버 정리(style 제거), 게시 → 공개 HTML에 SI 구조 그대로. 새 글 간편 편집 → 실시간 미리보기·소스·간편 왕복, 900px에서 위아래 쌓임, 스크린샷. 테스트 91개·타입 검사 5개 패키지·관리자 빌드 통과(linkedom 번들 미포함, 편집 청크 약 150KB gzip)
  - 발견·수정: 레이아웃 예약 id 목록 누락(teleports·krds-skip-link·close-nav·__nuxt·메뉴 접두어) → 실제 공개 HTML의 id로 보강. 편집기 밖에 초점이 있어도 커서 위치 서식이 눌린 상태로 보이던 문제(사용자 스크린샷에도 있음) → 편집기 안에 초점이 있을 때만 표시. 소스 칸 가로 스크롤 → 줄바꿈, 나란히 보기 폭 확대
  - 편집 방식 KRDS 탭 전환(hanui-cms `d4f17a5`, 사용자 요청): `.krds-tab-area .tab.line` 마크업. KRDS 원본은 role=tab을 li에 두고 안의 button이 초점을 받아 역할·초점이 어긋남 → role=tab·aria-selected·aria-controls를 button에, li는 presentation. 방향키·Home·End 이동, Enter·Space 선택(편집기가 바뀌므로 수동 선택), 간편 편집 불가 시 aria-disabled + 이유 연결(초점은 받음), 패널 role=tabpanel. 보기 전환은 같은 줄 오른쪽(KRDS fieldset min-width:100% 초기화). 브라우저로 키보드 이동·선택·불가 탭 Enter 무반응 확인
  - HTML 소스 코드 편집기(hanui-cms `5af7f55`, 사용자 요청 "VS Code 같은 코드 디자인·줄바꿈·들여쓰기"): CodeMirror 6 — 구문 색·줄 번호·현재 줄·태그 자동 닫기·짝 맞춤·접기·찾기·되돌리기·HTML 자동완성, 줄 바꿈 표시. 테마는 밝게 기본 + 어두운 테마 전환(aria-pressed, 브라우저에 기억) — 두 테마 모두 코드 색 대비 4.5:1 이상. Tab은 들여쓰기, Esc 다음 Tab으로 편집기 밖(CodeMirror 기본, 도움말 안내). 레이블·도움말·오류를 편집 영역에 aria 연결. "코드 정리"(블록 줄 나눔·들여쓰기, 글줄 안 요소는 같은 줄, pre 유지 — 화면 모양 같음, 테스트 5개), 한 줄 HTML은 소스 탭을 열 때 자동 정리. HTML 소스 탭을 열 때만 내려받음(약 193KB gzip 별도 파일). 불러오기 실패 시 기본 입력칸으로 대체(브라우저에서 요청 차단해 확인)
  - 사용자 결정으로 조정(hanui-cms `c357f2d`): 코드 정리·어두운 테마 버튼 제거 → **어두운 테마 고정**, 코드 정리는 소스 탭을 열 때·붙여 넣을 때 자동(입력 중에는 정리 안 함 — 커서 유지), 앞뒤 빈 문단 제거. 미리보기의 보이는 "미리보기" 글씨 제거 — 영역 이름은 aria-label "본문 미리보기 (공개 화면 모양)"로 유지(접근성 트리에서 region 이름 확인), 점선 테두리·보기 전환·빈 본문 안내로 시각 구분
  - 소스 미리보기 글자 수정(hanui-cms `627b0ec`, 사용자 승인 — 탭 3개 유지): HTML 소스 탭의 미리보기를 텍스트 수정 편집기(publicLook)로 — 미리보기에서 글자를 고치면 소스에 반영, 소스를 고치면 미리보기 갱신. 같은 제한(Enter·서식·덩어리 넘는 삭제 차단). class 없는 표에 입힌 KRDS 틀은 data-ce-added로 표시해 내보낼 때 걷어냄(소스에 섞이지 않음 확인). 편집 중(초점 있음)에는 밖에서 들어온 값으로 다시 그리지 않고 초점이 빠질 때 맞춤(커서 튐 방지). 미리보기에서는 대체텍스트 목록 숨김(소스에서 수정). 한 화면 두 편집기의 id 충돌 방지(useId). 간편 편집 탭의 미리보기는 보기 전용 유지
  - 발견·수정: 개발 서버에 새 의존성을 넣으면 Vite가 다시 최적화해 비동기 컴포넌트를 불러오지 못하는 일(504) → 실제 배포에서도 캐시·네트워크로 생길 수 있어 대체 입력칸 추가(Vue errorComponent는 부모 props를 못 받아 loader에서 대체)
  - 남은 것: 한글 IME(실제 키보드 조합)로 텍스트 수정·코드 편집기 확인, 코드 편집기 화면낭독기 실제 확인, 실제 백엔드 Java 정리기(jsoup Safelist)로 같은 허용 목록 구현, 정리 전후 차이를 서버 응답으로도 알려 줄지 검토
- [x] **1차 독립 검토** (2026-10-02, decisions.md 2026-09-21 "작업 모델과 검증 원칙") — 맥락을 공유하지 않은 검토자 4명(Opus, 읽기 전용): 보안 / 접근성·KRDS / 동작 정확성 / 계약·테스트. 판정은 모두 REQUEST CHANGES. High 7, Medium 약 17, Low 20여 건
  - **고친 것 — 1차** (hanui-cms `8ce80f4`)
    - 보안
      - [H] HTML 직렬화가 속성값 `&`를 이스케이프하지 않아 브라우저가 한 번 더 디코딩하면 금지 주소로 바뀜(linkedom 직렬화 차이로 mock에서 저장형 XSS) → 직접 직렬화, 정리 결과 멱등 보장(수렴 확인)
      - [H] `id="__NUXT_DATA__"` 등 예약 id로 Nuxt 데이터 가로채기 → 정리기가 예약·`__`·메뉴 접두어·형식 위반 id를 지움
      - [M] 로그인 응답 차이로 계정 존재가 드러남 → 없는 아이디도 같은 해시 계산·같은 잠금
      - [M] 파일 공개 판정이 본문 문자열 포함 → img src·a href만
      - [M] 파일 시그니처 확인이 계약에만 있음 → mock도 머리 바이트 확인
      - [L] target 대소문자·이름 있는 창에도 rel, 없는 아이디는 감사 기록에 남기지 않음
    - 계약
      - [H] 404·405 누락 → 추가
      - [H] 스키마 오타를 계약 테스트가 놓침 → Ajv 엄격 모드(모든 스키마 컴파일, 오타 감지 자체 시험)
      - 계약의 **모든 동작을 한 번 이상 호출했는지** 확인하는 테스트 추가
      - 파일 열람 규칙·상단고정 번호·페이지 칸 버리기·메뉴 대상·로그인 잠금·감사 기록 매핑 시나리오 추가
      - AuditEvent action enum, LoginResponse.token 선택, ErrorBody code를 TS와 클라이언트에 반영
    - 동작
      - [M] 이미지만 있는 본문 게시 불가 → 이미지·표가 있으면 내용으로 봄(새 계약 테스트가 다시 잡음)
      - [M] 화면 역할 정보가 갱신되지 않음 → 앱 시작·403 때 현재 사용자 다시 받기
      - [L] 휴지통 페이지를 가리키는 메뉴 저장 차단 → 허용(방문자에게만 숨김), 재휴지통 409
  - **고친 것 — 2차** (hanui-cms `0058cc0`, hanui `4c7155d`)
    - 동작
      - [H] 미저장 편집 중 게시 중단하면 입력이 확인 없이 사라짐 → 상태·버전만 반영하고 입력 유지, 휴지통 확인 창에 경고. 간편 편집기는 외부 값 동기화 watch
      - [H] 소스 입력 직후 미리보기를 편집하면 소스 입력이 사라짐(지연·대기 경쟁) → 미리보기는 최신 원본으로 다시 그린 뒤 편집(마우스는 클릭 좌표에 커서 복원), 내보내기 전 원본 변경 감지 시 거부·안내, 서버와 같은 정리 형태로 내보내기
      - [M] 코드 정리가 `&nbsp;` 간격을 지우고, 소스 탭만 열어도 "변경 있음" → HTML 공백만 접기, 태그 사이 공백만 다른 것은 변경으로 보지 않음(화면·mock 모두)
      - [M] 새 글 첫 저장 뒤 화면 내 이탈 확인이 안 걸림 → 화면에 붙은 라우터 가드
      - [M] 처음 편집 방식이 250ms 동안 간편 편집으로 열림 → 지연 없이 판정
      - [L] 게시판을 바꾸면 분류 초기화, 텍스트 수정 탭도 정리된 HTML만 그림(원본 innerHTML 제거)
      - [L] 원래 있던 draggable 보존
    - 접근성
      - [H] 관리자 화면 이동 뒤 초점이 BODY로 사라짐 → 새 화면 h1으로 초점(같은 화면 컴포넌트 이동은 제외)
      - [M] 필수 표시가 화면에 없음 → 라이브러리 FormField에 보이는 "(필수)"(낭독은 aria-required)
      - [M] 편집 영역 테두리 대비 2.01:1 → KRDS 입력창 토큰
      - [M] 메뉴 순서 변경 뒤 오류가 이웃 칸에 붙음 → 이동·빼기 때 오류 초기화
      - [M] 같은 알림이 다시 읽히지 않고 오래된 알림이 남음 → 비웠다 넣기·2초 유지 규칙
      - [M] 게시 전 검사가 이전 건수를 알림 → 갱신 뒤 계산
      - [L] 어두운 편집기 주석색(현재 줄 4.16:1 → 5.9:1)과 주석 대비값 실측으로 수정, 관리자 새 창 링크 sr-only "(새 창)", 첨부 오류 role=alert, 복원 실패 시 안내로 초점, 대체텍스트 칸 이름에 파일 이름, 목록 Tab 안내, 404 문구
    - 공개
      - [L] 브라우저에서 화면을 옮길 때 글·페이지를 새로 받음(게시 중단 반영)
  - **그대로 둔 것(이유)**
    - 공개 목록 1쪽 상단고정 글 중복 표시 — **사용자 결정(2026-10-02): 지금처럼 유지(A)** — 1쪽 맨 위에 한 번 + 원래 번호 자리에 한 번
    - 게시글 재게시 시 첫 게시일 유지(공개용 게시일 규칙)
    - 화면의 외부 이미지 검사가 서버보다 느슨함(브라우저는 업로드 목록을 모름, 서버가 막음)
    - 오류 요약과 칸 메시지가 함께 낭독됨(라이브러리 FormField role=alert — 실제 화면낭독기로 확인 후 판단)
    - 실제 백엔드 몫(CSP·보안 헤더, IP 단위 제한, 무작위 세션 ID, 스트림 크기 제한, 참조 테이블)은 openapi `실제 백엔드 추가 요구`에 기록
  - **확인**
    - 테스트: api 78·admin 22·site-config 15·views 6(=121), 라이브러리 344. 타입 검사 5개 패키지, 관리자 빌드, 계약 lint
    - 브라우저(Playwright MCP): 메뉴 Enter → h1 초점, 필수 표시, SI 본문 처음 방식=텍스트 수정, 소스 탭을 열어도 변경 없음·nbsp 유지, 소스 "ABC" 입력 직후 미리보기 클릭·입력 → 둘 다 보존, 게시 중단 시 미저장 제목 유지, 같은 알림 재낭독(DOM 비웠다 채움)
  - **기록 정정**: 이전 항목의 "테스트 91개"는 실제 97개, "코드 정리 테스트 5개"는 6개였음. "계약 테스트가 실제 요청·응답을 모두 검사"는 과장이었음(호출 안 한 동작·404·405 누락) → 이번에 모든 동작 호출 확인을 추가. query·path 파라미터·multipart·비JSON 응답 본문은 여전히 스키마 검사 밖
  - **남은 것**
    - 실제 화면낭독기·한글 IME·200% 확대·고대비 모드 확인 — 사용자 확인 예정, 점검표: [verification/manual-checks-2026-10-02.md](verification/manual-checks-2026-10-02.md)
    - [x] pnpm audit (2026-10-02): high 1건 — `node-forge` ≤1.4.0 RSA 서명 검증 결함(GHSA-86w9-cpqp-85rv). 경로 `apps/public > nuxt > @nuxt/cli > listhen > node-forge`(개발 서버의 HTTPS 인증서용). 공개 사이트 빌드 결과(.output)에 포함되지 않음을 확인, 수정 버전 없음 → **개발 도구 한정으로 보류**, 수정 버전이 나오면 갱신. 운영 배포물 기준으로는 납품 전 다시 감사
    - [x] 계약 lint를 `pnpm test`에 연결 (hanui-cms, api 패키지: `pnpm lint:contract && vitest run`, @redocly/cli 2.57.0 고정). 의도한 예외 1건(변경 기록 DELETE는 405만 — 기록 보존)은 `.redocly.lint-ignore.yaml`. CI는 아직 없음
- [x] **1차 독립 검토 OK** (2026-10-02, hanui-cms `dc0e67a`) — 같은 4개 관점의 검토자가 수정분을 다시 확인
  - **재검증 결과**: High 7건 모두 PASS — 보안 PASS×2, 동작 정확성 PASS×2(APPROVE), 계약·테스트 PASS×3(APPROVE), 접근성 High PASS
  - **재검증에서 새로 나온 것 → 반영**
    - [M] 휴지통 h1에 남아 있던 화면 전용 `outline: none` 때문에 키보드 이동 뒤 초점 표시가 안 보임 → 규칙 삭제. 브라우저(Playwright MCP)에서 메뉴 Enter → h1 `:focus-visible`, 2px 실선 테두리 확인
    - [M] 계약 테스트가 JSON을 약속한 응답에 다른 형식이 와도 통과 → 실패 처리
    - [L] 본문 변경 판정(관리자 dirty·mock 미게시 변경)을 공용 규칙 `normalizeBodyForCompare`로 통일 — 블록 경계 공백만 무시, 글줄 요소 사이 공백·pre는 그대로 비교
    - [L] 코드 정리: 글줄 요소 안의 pre가 공백이 접히던 문제 → 자리표시로 빼 두었다가 되돌림
    - [L] 세션이 끝나 로그인으로 가는 이동에는 "저장하지 않은 변경" 확인을 띄우지 않음
    - [L] 보고 있는 중에 강등되면(403 뒤 사용자 정보 갱신) 권한 없음 화면으로 이동
    - [L] 텍스트 수정 탭은 입력마다 정리를 다시 돌리지 않음(getLatest 제거 — 이 탭에서는 원본을 그 편집기만 바꿈)
    - [L] 정제기: 속성 이름 형식 제한(`^[a-z][a-z0-9-]*$`), Nuxt·Vue·편집기 내부용 data 속성(`data-nuxt-*`·`data-island-*`·`data-prehydrate-*`·`data-v-*`·`data-ce-*` 등) 제거
    - [L] mock 로그인 시도 기록에 만료 정리(임의 아이디로 기록이 끝없이 늘지 않게)
    - [L] 계약 문서의 매개변수·요청 본문(JSON·multipart)·응답 스키마도 엄격 모드로 컴파일
    - [L] 401 → 로그인 화면 이동(이유·원래 주소 유지)과 강등 이동 라우터 테스트 추가. 이를 위해 관리자 API 클라이언트가 전역 fetch를 호출할 때 찾도록 바꿈
    - [L] 어두운 편집기 주석색 대비 주석을 실측값(6.6:1, 현재 줄 위 5.5:1)으로 정정
  - **확인**: 테스트 api 83·admin 25·site-config 15·views 6(=129), 타입 검사 5개 패키지, 관리자·공개 빌드
  - **한계**: 위 반영분은 자체 테스트·브라우저로 확인했고, 독립 검토자가 다시 보지는 않았음(High가 아닌 Medium·Low 수정). 요청의 query·path 매개변수 값과 multipart 본문은 여전히 실제 값 검사 밖(스키마 컴파일만 확인)
  - **남은 작은 것**: 메뉴설정 오류 요약이 사라질 때 안내 없음, 첨부 오류가 업로드 버튼에 describedby로 연결되지 않음(라이브러리 FileUpload)
- [ ] **2000n 구축 테스트** (2026-10-06~) — 이어 하기 순서·현재 상태·다음 할 일: [verification/2000n-build-test.md](verification/2000n-build-test.md)
- [ ] 1차 남은 것 (→ v1-roadmap §4)
- [ ] (아이디어, 2026-10-02 사용자 제안 — 2차 시작 때 범위 결정) **KRDS 블록 조합 글쓰기**: 네이버 블로그처럼 글 사이 [+] 버튼으로 개발자가 등록한 KRDS 블록(안내 박스·단계 안내·정보 표·이미지+설명·연락처·바로가기 버튼·주의 문구 등)을 넣고 글자만 고친다(텍스트 수정 편집기 재사용, 결과는 HTML). 블록 위·아래 이동·복제·삭제. 처음엔 JS 없는 정적 블록부터(탭·아코디언은 공개 사이트 재활성화 필요). [+] 메뉴·이동의 키보드 조작·결과 안내, 블록 안 제목 단계 자동 조정(또는 게시 전 검사)을 처음부터 접근성 기준으로. 로드맵상 가장 가까운 항목: v1 이후 "게시글 템플릿": 백엔드·API 계약, 실제 저장·세션, 설치·백업 문서, 외부 점검(G01~G07), 사용 확인
  - [x] 공개 쪽 게시판을 관리자가 만든 게시판 목록 기반으로 전환 (2026-10-01, hanui-cms `24a58cd`): 공개 API 게시판 목록·글 분류, 라우트 미들웨어(board.global)에서 게시판 존재 확인(없으면 404)·메뉴에 없는 게시판의 현재 위치("홈 > 게시판"), 게시판별 목록 수 적용, **분류 필터·분류 열**(GET 폼, 목록·상세 복귀 시 분류·검색어 유지), 상세에 분류 표시. 관리자에서 만든 게시판이 공개 사이트에서 바로 열리는 것 확인
  - [x] 라이브러리 수정(hanui `cab27de`): Select가 SSR HTML에 선택 option의 `selected`를 출력하지 않아 JS 실행 전 "전체"로 보이던 문제 → option에 selected 바인딩, SSR 테스트 2개 추가(라이브러리 테스트 343개)
  - [ ] 새 게시판을 공개 메뉴에 노출하는 것은 메뉴설정(1차) 작업에서 연결
  - [ ] 남은 확인: 상세 화면에서 주메뉴·사이드메뉴가 목록 링크에 `aria-current="page"`를 붙임(정확히는 상위 위치 표시) — 라이브러리에서 `location` 값 지원 검토
- [ ] 검증 결과를 기준으로 CMS 이식 범위와 일정 정리
- [ ] Checker의 실제 검사 항목을 KRDS·접근성·수동 확인 항목으로 정리

위 항목은 작업 목록이며 일괄 실행이나 프레임워크 전환 완료를 뜻하지 않는다. 다음 작업의 완료 근거와 새로 발견한 문제를 이 문서에 이어서 기록한다.

## Vue 패키지 배포 (2026-10-01)

- [x] `@hanui/vue@0.2.0` npm 게시 (Release 워크플로 run 36794245811, Trusted Publishing, provenance 확인). `latest` = 0.2.0
- [x] `packages/vue-cli` 제거, React 패키지 private 처리, 저장소 시크릿 전부 삭제(NPM_TOKEN, 토큰값이 이름으로 들어간 시크릿)
- [x] npm 기존 버전 deprecate: `@hanui/vue@<0.2.0`, `@hanui/vue-components` (2026-10-01 npm 조회로 확인)
- [x] 발급한 npm 2FA 우회 토큰 폐기 (사용자 처리)
- [x] 태그 트리거 `publish.yml` 제거 (게시는 release.yml로 일원화)
- [x] hanui-cms: Docker/CI 빌드 전 `link:` → npm 버전 전환 (2026-10-15 `^0.3.0`, 개발 중 옆 저장소 연결은 `HANUI_VUE_LOCAL=1`, Docker는 `--frozen-lockfile`, prepare.sh 제거) — 지금은 `deploy/prepare.sh`가 옆 저장소 소스로 묶음(tgz)을 만들어 Docker 빌드에 씀(2026-10-15). npm 0.2.0은 화면이 쓰는 기능보다 오래됨 → 2026-10-15 사용자 승인으로 **@hanui/vue 0.3.0 게시**(release.yml Trusted Publishing, provenance 서명, GitHub Release 생성).
