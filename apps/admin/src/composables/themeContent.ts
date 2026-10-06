import siteCss from '@hanui-cms/site-config/site.css?raw';

/**
 * 사이트 본문 CSS(site-config/src/site.css)가 꾸미는 클래스 — 사이트 가져오기의 "원본 클래스 정리"에서 기본으로 남긴다.
 * (미리보기는 main.ts가 같은 CSS를 이미 불러온다)
 */
const KEEP = new Set(
  [...siteCss.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]!).filter((c) => !/^(cms-|krds-)/.test(c))
);

export const themeKeepClasses = async () => KEEP;
