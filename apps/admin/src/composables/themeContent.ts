import { PUBLIC_SITE, SITE_THEME } from '../config';

/**
 * 공개 사이트 테마의 고유 본문 블록 CSS (KRDS + 기관 브랜드 ②) — public/themes/<테마>/content.css
 * - 미리보기(편집기·가져오기)에 같은 CSS를 불러와 공개 화면과 같게 보인다.
 * - 사이트 가져오기의 "원본 클래스 정리"에서 이 CSS가 꾸미는 클래스는 기본으로 남긴다(조직도 등 고유 블록).
 */
export const themeContentUrl = SITE_THEME ? `${PUBLIC_SITE.replace(/\/$/, '')}/themes/${SITE_THEME}/content.css` : null;

/** 미리보기용 CSS를 한 번만 불러온다 */
export const loadThemeContentCss = () => {
  if (!themeContentUrl || typeof document === 'undefined' || document.querySelector('link[data-theme-content]')) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = themeContentUrl;
  link.dataset.themeContent = '';
  document.head.appendChild(link);
};

let keep: Promise<Set<string>> | null = null;
/** 테마 CSS가 꾸미는 클래스 이름 (못 읽으면 빈 목록) */
export const themeKeepClasses = () =>
  (keep ??= themeContentUrl
    ? fetch(themeContentUrl)
        .then((r) => (r.ok ? r.text() : ''))
        .then((css) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]!).filter((c) => !/^(cms-|krds-)/.test(c))))
        .catch(() => new Set<string>())
    : Promise.resolve(new Set<string>()));
