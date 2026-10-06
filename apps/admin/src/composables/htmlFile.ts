import { parseDocument } from './htmlBody';
import { formatHtml } from './formatHtml';

/**
 * 본문 HTML 파일 내려받기·올리기 — 개발자가 IDE에서 본문을 고칠 때 (decisions.md 2026-10-06 · CMS에서 페이지 추가).
 * 원본은 DB 하나다. 파일 첫 줄에 어느 글·페이지의 몇 번째 버전인지 적어 두고, 올릴 때 그사이 바뀌었는지 확인한다.
 */
export interface HtmlFileMeta {
  kind: 'page' | 'post';
  id: number;
  version: number;
}

const MARK = /^\s*<!--\s*hanui-cms\s+(page|post):(\d+)\s+version:(\d+)[^>]*-->\s*/i;
export const HTML_FILE_MAX = 2 * 1024 * 1024;

/** 내려받을 파일 내용 — 첫 줄 표시 주석 + 정리한 본문 */
export const toHtmlFile = (html: string, meta: HtmlFileMeta, at = new Date()) =>
  `<!-- hanui-cms ${meta.kind}:${meta.id} version:${meta.version} downloaded:${at.toISOString()} — 이 줄은 지우지 마세요(올릴 때 그사이 바뀌었는지 확인합니다) -->\n` +
  `${formatHtml(html, parseDocument)}\n`;

/** 파일 이름 — 페이지는 주소(about/history → about-history.html), 글은 post-번호.html */
export const htmlFileName = (meta: HtmlFileMeta, path?: string) =>
  meta.kind === 'page' && path ? `${path.replace(/\//g, '-')}.html` : `${meta.kind}-${meta.id}.html`;

/**
 * 본문 영역 찾기 — 퍼블리셔 HTML은 헤더·메뉴·푸터까지 들어 있다.
 * 약속: 본문 영역에 `data-cms-body` 속성을 붙인다(docs/publishing-guide.md). 없으면 흔한 이름 순서로 찾는다.
 */
export const BODY_CANDIDATES = ['[data-cms-body]', '#contents', '.contents', '#content', '.content', 'main', 'article'];

export interface ParsedHtmlFile {
  /** 본문으로 쓸 HTML */
  html: string;
  /** 첫 줄 표시 (없으면 null — 직접 만든 파일) */
  meta: HtmlFileMeta | null;
  /** 전체 문서(<html>·<head>)였으면 true */
  fullDocument: boolean;
  /** head 안 style·link(CSS)가 있었는지 — 본문에 쓰이지 않음을 알린다 */
  hadHeadStyles: boolean;
  /** 본문을 가져온 영역 (예: '[data-cms-body]', '.contents'). 영역을 못 찾아 body 전체를 가져왔으면 'body' */
  region: string;
  /** data-cms-title로 표시한 제목 (없으면 null) */
  title: string | null;
  /** 문서의 <title> (없으면 null) */
  docTitle: string | null;
  /** 본문 영역 안의 입력 요소(form·input·select·textarea) 수 — 저장할 때 지워진다. 많으면 게시판·기능 화면 */
  formCount: number;
  /** 본문 영역 안 첫 제목(h1~h3) 글자 (없으면 null) */
  firstHeading: string | null;
}

/** 주석(<?php ?> 포함)·스크립트는 본문에서 뺀다 — 저장할 때 서버도 지운다 */
const stripNoise = (root: Element) => {
  const walker = root.ownerDocument.createTreeWalker(root, 128 /* SHOW_COMMENT */);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((c) => c.parentNode?.removeChild(c));
  root.querySelectorAll('script, noscript, style, link').forEach((el) => el.remove());
};

export const parseHtmlFile = (text: string): ParsedHtmlFile => {
  const source = text.replace(/^\uFEFF/, '');
  const m = MARK.exec(source);
  const meta = m ? { kind: m[1]!.toLowerCase() as HtmlFileMeta['kind'], id: Number(m[2]), version: Number(m[3]) } : null;
  const rest = m ? source.slice(m[0].length) : source;
  const fullDocument = /<(html|head|body)[\s>]/i.test(rest);
  const doc = parseDocument(fullDocument ? rest : `<!doctype html><html><body>${rest}</body></html>`);
  const hadHeadStyles = !!doc.head.querySelector('style, link[rel~="stylesheet"]');
  const titleEl = doc.querySelector('[data-cms-title]');
  const title = titleEl ? (titleEl.textContent ?? '').replace(/\s+/g, ' ').trim() || null : null;
  // 조각 파일(본문만)은 그대로, 전체 문서·표시 있는 파일은 본문 영역만
  const found = fullDocument || doc.querySelector('[data-cms-body]') ? BODY_CANDIDATES.find((sel) => doc.body.querySelector(sel)) : undefined;
  const regionEl = found ? doc.body.querySelector(found)! : doc.body;
  // 제목은 CMS가 그리므로 본문 안의 제목 표시 요소는 뺀다
  if (titleEl && regionEl.contains(titleEl)) titleEl.remove();
  const formCount = regionEl.querySelectorAll('form, input, select, textarea').length;
  const textOf = (el: Element | null) => (el ? (el.textContent ?? '').replace(/\s+/g, ' ').trim() || null : null);
  const docTitle = textOf(doc.querySelector('title'));
  const firstHeading = textOf(regionEl.querySelector('h1, h2, h3'));
  stripNoise(regionEl);
  return {
    html: formatHtml(regionEl.innerHTML.trim(), parseDocument),
    meta,
    fullDocument,
    hadHeadStyles,
    region: found ?? 'body',
    title,
    docTitle,
    formCount,
    firstHeading,
  };
};

/** 올리기 전에 알릴 것 — 비어 있으면 바로 바꿔도 된다 */
export const uploadWarnings = (file: ParsedHtmlFile, current: HtmlFileMeta, dirty: boolean): string[] => {
  const warnings: string[] = [];
  if (file.fullDocument && file.region === 'body') {
    warnings.push('본문 영역 표시(data-cms-body)나 흔한 본문 이름(#contents·.contents·main 등)을 찾지 못해 <body> 전체를 가져옵니다. 헤더·메뉴·푸터가 섞일 수 있습니다.');
  }
  if (file.meta && (file.meta.kind !== current.kind || file.meta.id !== current.id)) {
    warnings.push(`다른 ${file.meta.kind === 'page' ? '페이지' : '글'}(${file.meta.id}번)에서 내려받은 파일입니다.`);
  } else if (file.meta && file.meta.version !== current.version) {
    warnings.push(`내려받은 뒤 다른 사람이 저장했습니다(버전 ${file.meta.version} → ${current.version}). 올리면 그 변경을 덮어씁니다.`);
  }
  if (dirty) warnings.push('화면에 저장하지 않은 변경이 있습니다. 올리면 지금 본문이 파일 내용으로 바뀝니다.');
  return warnings;
};
