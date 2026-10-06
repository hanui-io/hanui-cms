# CMS 퍼블리싱 가이드

퍼블리싱한 HTML을 hanui CMS 페이지로 옮길 때 지킬 약속입니다. 헤더·메뉴·푸터까지 들어 있는 완성 HTML 파일을 그대로 올려도, 아래 표시가 있으면 CMS가 본문만 가져옵니다.

## 1. 본문 영역 표시 — `data-cms-body`

페이지마다 바뀌는 내용을 감싼 요소에 `data-cms-body` 속성을 붙입니다. CMS는 **이 요소 안쪽만** 페이지 본문으로 가져옵니다.

```html
<body>
  <header>…주메뉴…</header>
  <main>
    <nav class="lnb">…왼쪽 메뉴…</nav>
    <h2 data-cms-title>센터소개</h2>
    <div class="contents" data-cms-body>
      <p class="txt_introduce">안녕하십니까 …</p>   ← 여기부터
      …                                             ← 여기까지가 본문
    </div>
  </main>
  <footer>…</footer>
</body>
```

- 클래스 이름은 자유입니다(`.contents`, `#content` 등). CMS는 속성만 봅니다.
- 표시가 없으면 `#contents` → `.contents` → `#content` → `.content` → `main` → `article` 순서로 찾고, 아무것도 없으면 `<body>` 전체를 가져오기 전에 경고합니다.
- 헤더·푸터·왼쪽 메뉴·현재 위치(breadcrumb)는 본문에 넣지 않습니다. CMS 공개 사이트의 공통 틀과 메뉴설정이 그립니다.

## 2. 페이지 제목 — `data-cms-title`

페이지 제목 요소에 `data-cms-title`을 붙입니다. 본문 영역 안에 있으면 본문에서 빠집니다(CMS가 페이지 제목을 1단계 제목으로 그림).

## 3. 본문 작성 규칙

| 항목 | 규칙 |
| --- | --- |
| 제목 단계 | 본문은 `h2`부터, 단계를 건너뛰지 않음 (페이지 제목이 `h1`) |
| 이미지 | `alt` 필수(꾸밈용은 `alt=""`). 경로는 상대·루트·전체 주소 모두 가능 — CMS에서 이미지 폴더를 올리면 **파일 이름**으로 짝을 맞춤. 폴더가 달라도 파일 이름은 겹치지 않게 |
| 이미지 형식 | PNG·JPG·WebP·GIF, 20MB 이하. 5초 넘게 움직이는 GIF는 피함(멈출 수 없음) |
| 표 | `caption`과 `th`(`scope="col"`/`"row"`) 사용 |
| 링크 | 새 창은 `target="_blank"`와 안내 문구("새 창") |
| 클래스 | KRDS 클래스를 먼저 쓰고, 없는 모양만 `site-` 접두사 클래스로 |
| 인라인 style | 기관 설정이 "일부 허용"이면 너비·정렬·여백·테두리·색 등만 남음. `position`·`z-index`·`url()`·`display:none`은 지워짐 |
| 쓰지 않는 것 | `script`, `iframe`, `form`·입력 요소, `onclick` 같은 이벤트 속성 — 저장할 때 지워짐 |
| id | 영문으로 시작. `wrap`·`container`·`main-content`·`gnb-…` 등 공개 화면 틀이 쓰는 이름은 피함(자동 고치기로 바꿀 수 있음) |

## 4. CSS

- `<head>`의 CSS는 CMS 본문에 쓰이지 않습니다.
- 본문용 CSS는 개발자가 사이트 전용 CSS(`packages/site-config/src/site.css`)에 옮깁니다. 선택자는 `.cms-post-body .site-…`처럼 본문 안으로만.
- bootstrap 등 전체 CSS 프레임워크는 가져오지 않습니다(KRDS와 충돌).

## 5. 게시판 화면

목록·상세·글쓰기 같은 게시판 화면은 HTML 페이지로 올리지 않습니다. CMS 게시판관리에서 게시판을 만듭니다.

## 6. 올리는 순서

1. 내용관리 → 페이지 추가(주소·제목) 또는 기존 페이지 열기
2. "HTML 파일 → 올리기"로 완성 HTML 파일 선택 → 본문 영역만 들어옴
3. "본문 이미지 → 이미지 폴더 올리기"로 이미지 연결
4. 게시 전 검사(필요하면 자동 고치기) → 저장 → 게시
5. 메뉴설정에서 메뉴에 연결
