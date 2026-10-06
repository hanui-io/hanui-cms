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

export interface ParsedHtmlFile {
  /** 본문으로 쓸 HTML */
  html: string;
  /** 첫 줄 표시 (없으면 null — 직접 만든 파일) */
  meta: HtmlFileMeta | null;
  /** 전체 문서(<html>·<head>)였으면 true — body 안만 쓴다 */
  fullDocument: boolean;
  /** head 안 style·link(CSS)가 있었는지 — 본문에 쓰이지 않음을 알린다 */
  hadHeadStyles: boolean;
}

export const parseHtmlFile = (text: string): ParsedHtmlFile => {
  const source = text.replace(/^﻿/, '');
  const m = MARK.exec(source);
  const meta = m ? { kind: m[1]!.toLowerCase() as HtmlFileMeta['kind'], id: Number(m[2]), version: Number(m[3]) } : null;
  const rest = m ? source.slice(m[0].length) : source;
  const fullDocument = /<(html|head|body)[\s>]/i.test(rest);
  if (!fullDocument) return { html: formatHtml(rest.trim(), parseDocument), meta, fullDocument, hadHeadStyles: false };
  const doc = parseDocument(rest);
  const hadHeadStyles = !!doc.head.querySelector('style, link[rel~="stylesheet"]');
  return { html: formatHtml(doc.body.innerHTML.trim(), parseDocument), meta, fullDocument, hadHeadStyles };
};

/** 올리기 전에 알릴 것 — 비어 있으면 바로 바꿔도 된다 */
export const uploadWarnings = (file: ParsedHtmlFile, current: HtmlFileMeta, dirty: boolean): string[] => {
  const warnings: string[] = [];
  if (file.meta && (file.meta.kind !== current.kind || file.meta.id !== current.id)) {
    warnings.push(`다른 ${file.meta.kind === 'page' ? '페이지' : '글'}(${file.meta.id}번)에서 내려받은 파일입니다.`);
  } else if (file.meta && file.meta.version !== current.version) {
    warnings.push(`내려받은 뒤 다른 사람이 저장했습니다(버전 ${file.meta.version} → ${current.version}). 올리면 그 변경을 덮어씁니다.`);
  }
  if (dirty) warnings.push('화면에 저장하지 않은 변경이 있습니다. 올리면 지금 본문이 파일 내용으로 바뀝니다.');
  return warnings;
};
