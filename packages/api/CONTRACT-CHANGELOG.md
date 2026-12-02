# API 계약 변경 기록

`openapi.yaml`(HANUI CMS API)의 버전과 바뀐 내용. 화면(apps/public·apps/admin)과 백엔드(apps/backend)는 이 계약을 기준으로 만든다.

## 버전 규칙

`주.부.수` (예: 1.2.0) — 계약 맨 위 `info.version`과 이 문서를 같은 커밋에서 바꾼다.

| 바뀐 것 | 올릴 자리 | 예 |
| --- | --- | --- |
| 기존 화면·백엔드가 깨지는 변경 — 동작·칸 삭제, 이름·형식 변경, 필수 칸 추가, 상태 코드 의미 변경 | **주** | 1.4.0 → 2.0.0 |
| 깨지지 않는 추가 — 새 동작, 선택 칸 추가, 새 오류 코드 | **부** | 1.4.0 → 1.5.0 |
| 설명·예시·오타만 | **수** | 1.4.0 → 1.4.1 |

- 1.0.0부터 적용한다. 그 전(0.x)은 화면을 만들며 자주 바뀌던 단계다.
- 주 버전을 올리는 변경은 먼저 decisions.md에 기록하고, 없앨 동작은 한 부 버전 동안 `deprecated: true`로 남긴 뒤 지운다.
- 계약을 바꾸면 같은 커밋에서 TS 타입(`src/types.ts`·`src/admin-types.ts`)·mock 서버·계약 테스트를 함께 고친다(`pnpm --filter @hanui-cms/api test`가 어긋남을 잡는다). 백엔드가 붙은 뒤에는 같은 계약 테스트를 실제 서버에도 돌린다.

## 기록

### 1.3.0 (2026-11-13) — 게시판 목록 형태(갤러리) (추가만)

- `BoardListType`(`list`·`gallery`) 추가. `AdminBoard`·`PublicBoard` 응답에 `listType`(필수), `AdminBoardInput`·`AdminBoardUpdateInput`에 `listType`(**선택**).
  - 입력에서 선택으로 둔 이유: 이 칸을 보내지 않는 기존 화면이 그대로 동작해야 한다. 서버가 빠진 값을 `list`로 채운 뒤 검사한다(`normalizeBoardInput`·`BoardPolicy.normalizeListType`). 보냈는데 값이 틀리면 `fieldErrors.listType`.
  - `fieldErrors` 키에 `listType`("목록 형태를 선택하세요.") 추가.
- `PublicPostSummary.thumbUrl`(선택): 갤러리 목록 썸네일 — 글에 붙은 **첫 이미지 첨부**의 `/files/{id}`. 첨부 첫 장이 아니라 첫 이미지다(pdf가 먼저 붙어도 이미지를 쓴다).
  - 이미지 첨부가 없으면 **칸을 보내지 않는다**(null이 아니라 생략). 백엔드 record가 `@JsonInclude(NON_ABSENT)`라서이고, mock도 같은 모양으로 맞췄다.
  - 대표 이미지 지정 칸도, 파일 대체텍스트 칸도 두지 않았다 — 목록 카드 전체가 제목을 이름으로 갖는 하나의 링크이므로 썸네일은 장식(`alt=""`)이다. 경위는 `hanui`의 `docs/worklog/2026-11.md`(2026-11-13).
  - 관리자 목록 응답에는 넣지 않았다. 공개 목록 질의에만 붙여 관리자 화면이 파일을 보지 않게 했다.
- DB: `V13__board_list_type.sql` (`boards.list_type`, 기본값 `'list'`).

### 1.2.0 (2026-10-16) — 로그인 만료 전 안내 (추가만)

- `AdminUser.sessionTimeoutSeconds`(선택): 아무 요청이 없을 때 로그인이 유지되는 시간(초). 관리자 화면은 만료 2분 전에 알림 창(연장·로그아웃)을 띄운다 — KWCAG 2.2.1 응답시간 조절. 실제 백엔드는 `HANUI_SESSION_TIMEOUT`(기본 30분), mock은 30분.

### 1.1.1 (2026-10-15) — mock·백엔드 대조 결과 정리 (설명만)

같은 요청을 mock과 실제 백엔드에 보내 비교하는 대조 시험(`pnpm contract:parity`, 비정상 입력 포함 112개)을 만들고, 다르게 답하던 20곳을 맞췄다.
계약에 적혀 있지 않던 동작을 백엔드 기준으로 적었다 — 화면은 늘 올바른 값을 보내므로 화면 동작은 바뀌지 않는다.
- `version`이 빠지면 400(`fieldErrors.version`), 정수가 아니면 400 — 409는 올바른 정수가 서버 값과 다를 때만 (mock은 409였음).
- 요청 형식 오류(깨진 JSON·객체 아닌 본문·칸 종류 다름·숫자 아닌 경로 id)는 400 "요청 형식이 올바르지 않습니다."(`fieldErrors` 없음) — mock은 무시하고 저장하거나 401·404였음.
- 목록 `status`, 변경 기록 `category`·`result`가 정해진 값이 아니면 400, 변경 기록 날짜·쪽 형식이 틀리면 400 — mock은 200이었음.
- 메뉴 항목 id도 분류 id처럼 형식이 이상하거나 겹치면 새로 붙인다(`i-`) — mock은 받은 값 그대로였음.
- 아이디 없는 로그인은 잠금 횟수에 세지 않고 401 (백엔드·mock 함께 고침).
- `GET /api/admin/site-images`는 콘텐츠 담당자도 조회할 수 있다(글·페이지의 외부 이미지 가져오기가 상대 주소를 짝 맞출 때 씀 — 담당자는 403을 받고 "같은 이름 이미지가 없습니다"로 잘못 안내되던 결함). 이미지 바꾸기는 그대로 기관 관리자만.

### 1.1.0 (2026-10-13) — 계정 정책 (추가만)

- `AdminUser.passwordChangeRecommended`(비밀번호 주기 안내), `AdminUser.previousLogin {at, ip}`(직전 접속), `mustChangePassword`는 주기 강제일 때도 true.
- 사이트 설정 `passwordMaxAgeDays`(0~365, 기본 90)·`passwordExpiryAction`(notice·force) — 요청에서 빼면 지금 값 유지, 응답에는 늘 있음.
- 오류 코드 `account-dormant`(403, 90일 미접속 사용 중지)·`temp-password-expired`(403, 임시 비밀번호 72시간)·`rate-limited`(429).
- 설명 "계정 정책": 동시 로그인 끊기(새 로그인이 다른 세션을 끊음), 주기·미접속·임시 비밀번호·직전 접속, 로그인 시도 제한.
- mock은 설정 값만 저장하고 정책은 흉내 내지 않는다(실제 백엔드가 적용 — `pnpm contract:backend`로 확인).

### 1.0.0 (2026-10-13) — 동결 (계약 독립 검토 반영)

깨지는 변경(0.x 대비, 백엔드 착수 전이라 한 번에 정리):
- **파일·본문 CSS 주소를 상대 주소로**: `Attachment.url`·`logoSrc` = `/files/{id}`, `siteCssUrl`·`AdminSiteCss.url` = `/api/public/site-css?v=N` (`format: uri-reference`). 서버는 본문의 우리 파일 전체 주소를 상대 주소로 바꿔 저장하고, 공개 판정은 상대 주소만 본다. mock 저장분은 켤 때 자동으로 바꾼다.
- 요청의 첨부·로고는 `AttachmentRef {id}`(나머지 칸 무시), 게시글·페이지 요청은 `PostContentInput`·`PageContentInput`(첨부 10개, 본문 1MB).
- 칸 제한을 스키마에 적음: 게시판 이름 30자·분류 20자·중복 없음, 메뉴 분류 7개, 전화·팩스 형식, SNS https.

추가:
- `GET /api/admin/auth/csrf`(CSRF 토큰 쿠키) — 상태를 바꾸는 요청은 `X-XSRF-TOKEN` 헤더(로그인·로그아웃 포함), 403 `csrf-invalid`면 한 번 다시. 관리자 클라이언트 반영.
- 409 오류 코드: `version-conflict`·`invalid-state`·`protected-page`·`duplicate`·`last-admin`·`self-action` (mock 반영). 업로드·본문 CSS에 413.
- 설명에 적음: 빈 값(칸 빼기, `null`은 `logo`·`menuGroup`·`actor`만), 모르는 칸·값 무시, 시각·글자 수, 오류 본문 범위, 검사 순서, 정렬·쪽, 상태 규칙 표, 게시일 의미(게시글 처음·페이지 마지막), 상단고정 행, 오류 코드·`fieldErrors` 키 목록, 공개 값 만들기, 변경 기록 규칙, 1차에 없는 것, 임시 비밀번호 상태에서 되는 요청.
- 파일 공개 규칙에 본문 CSS 이미지 짝 추가, `fileId` 형식.
- 재검토 반영: 상대 주소 바꾸기를 공용 규칙(`html-policy.ts` `relativeFileUrls`)으로 옮김(정답 예제 `file-urls.json`), 정리기가 표의 `tr`을 `tbody`로 감쌈(브라우저와 서버 파서의 검사 위치 차이 없애기), 정리 멱등 검사, CSRF 토큰은 로그인·로그아웃·비밀번호 변경 때 새로(화면이 다시 받음), 사이트 설정 응답의 `logo`는 Attachment 전체, 검색어 100자(넘으면 400), 페이지 주소 규칙, 설정 필수 칸 `minLength`, `duplicate`는 입력 검사 뒤, 로그인 잠김 429 `login-locked` + `Retry-After`, 이미지 바꾸기의 404·이름 변경, 파일 MIME, 운영 배치(리버스 프록시).
- 규칙 코드 하나: 본문 정리·검사·CSS 변환은 TS 코드가 기준(백엔드는 Node 도우미), 정답 예제 `fixtures/*.json`(`fixtures.test.ts`가 만들고 확인). 예약 id 규칙을 정리기와 검사기에서 같게(대소문자 무시, `__` 접두어).

### 0.x (2026-10-02 ~ 2026-10-12) — 화면 만들며 바뀐 것 요약

- 2026-10-02 처음 작성: 공개·관리자 API, 인증·보안 기본값, 계약 테스트. 본문은 HTML이 원본(허용 목록 정리·게시 전 검사).
- 2026-10-02 독립 검토 반영: HTML 직렬화 이스케이프·정리 멱등, 예약 id 제거, 로그인 응답 균등화, 파일 공개 판정, 파일 시그니처 확인.
- 2026-10-06 본문 인라인 style 정책(`contentStyle` limited·strict)·`GET /api/admin/content-policy`, 외부 이미지 가져오기(`POST /api/admin/files/import`), 파일 정보 조회(`GET /api/admin/files`), GIF 허용, 페이지 추가(`POST /api/admin/pages`), 메뉴 분류 추가·삭제, 페이지 요약 `menuGroup`.
- 2026-10-12 사이트 본문 CSS(`GET /api/public/site-css`, `GET·PUT /api/admin/site-css`, `POST /api/admin/site-css/restore`, `PublicSite.siteCssUrl`), 사이트 이미지(`GET /api/admin/site-images`), 이미지 내용 바꾸기(`PUT /api/admin/files/{fileId}`), 업로드 파일 이름은 경로 없이 저장, 본문 제목 h3부터(`heading-top` 검사), 본문 글자 크기 키우기(`textBase`).
