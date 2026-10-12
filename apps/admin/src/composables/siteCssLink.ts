import { createPublicApi } from '@hanui-cms/api';
import { API_BASE } from '../config';

/** 관리자 미리보기도 공개 화면과 같은 본문 CSS를 쓰도록 <link>를 붙이거나 바꾼다 (변환 코드 없이 가볍게 — 앱 시작 때 불림) */
export const applySiteCssLink = (url?: string) => {
  let link = document.getElementById('site-css') as HTMLLinkElement | null;
  if (!url) return link?.remove();
  if (!link) {
    link = document.createElement('link');
    link.id = 'site-css';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
  }
  if (link.href !== url) link.href = url;
};

/** 앱을 열 때 한 번 — 공개 기관 정보에서 주소를 받는다(담당자 역할도 볼 수 있게) */
export const loadSiteCssLink = async () => {
  try {
    applySiteCssLink((await createPublicApi(API_BASE).getSite()).siteCssUrl);
  } catch {
    /* 본문 CSS 없이 미리보기 */
  }
};
