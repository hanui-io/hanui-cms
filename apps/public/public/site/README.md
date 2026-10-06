# 사이트 본문 CSS가 쓰는 디자인 이미지

`pnpm site-css`로 가져온 CSS는 `url(../../images/a.png)`를 `url(/site/images/a.png)`로 바꿉니다. 원본의 이미지 폴더를 이 아래에 같은 경로로 두세요(예: `site/images/comm/img-comm.png`).
본문 안 `<img>` 이미지는 여기가 아니라 CMS(사이트 가져오기·본문 이미지)로 올립니다.
