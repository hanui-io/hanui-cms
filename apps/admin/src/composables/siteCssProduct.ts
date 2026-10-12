import productCss from '@hanui-cms/site-config/site.css?raw';
import { keepClasses } from './siteCss';
import { adminApi } from './useAuth';

/** 화면용 — 원본 클래스 정리에서 기본으로 남길 클래스 (제품 기본 CSS + 올린 본문 CSS) */
export const themeKeepClasses = async () => keepClasses(productCss, await adminApi.getSiteCss().catch(() => null));
