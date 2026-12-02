import { describe, expect, it } from 'vitest';
import { parseBody, simpleBlockers } from './htmlBody';

const blockers = (html: string) => simpleBlockers(parseBody(html));

/** 간편 편집기가 표 넣기 버튼으로 실제로 만드는 HTML (3행 3열, 제목 행). */
const TIPTAP_TABLE =
  '<table style="min-width: 75px;">' +
  '<colgroup><col style="min-width: 25px;"><col style="min-width: 25px;"><col style="min-width: 25px;"></colgroup>' +
  '<tbody><tr><th><p></p></th><th><p></p></th><th><p></p></th></tr>' +
  '<tr><td><p></p></td><td><p></p></td><td><p></p></td></tr></tbody></table>';

describe('간편 편집 가능 여부', () => {
  it('간편 편집기가 다루는 본문은 막지 않는다', () => {
    expect(blockers('<h3>소개</h3><p><strong>굵게</strong> 그리고 <a href="/a" rel="noopener">링크</a></p>')).toEqual([]);
  });

  it('표 넣기 버튼이 만든 표를 막지 않는다 — 스스로 붙인 너비 style이라 구조가 아니다', () => {
    // 이 단정이 깨지면, 표를 넣은 사용자가 곧바로 간편 편집에서 쫓겨난다.
    expect(blockers(TIPTAP_TABLE)).toEqual([]);
  });

  it('너비 말고 다른 것을 정하는 style은 그대로 막는다', () => {
    expect(blockers('<table style="position: fixed">x</table>')).toContain('style 속성');
    expect(blockers('<table style="min-width: 75px; color: red">x</table>')).toContain('style 속성');
    // 너비 style이라도 표 바깥이면 막는다
    expect(blockers('<p style="min-width: 25px">x</p>')).toContain('style 속성');
  });

  it('간편 편집기가 못 다루는 태그와 속성은 이름을 알려준다', () => {
    expect(blockers('<section><p>본문</p></section>')).toContain('<section>');
    expect(blockers('<p class="tit">본문</p>')).toContain('class 속성');
    expect(blockers('<p id="top">본문</p>')).toContain('id 속성');
  });

  it('표의 셀 속성은 허용 목록 그대로다', () => {
    expect(blockers('<table><tbody><tr><th scope="col" colspan="2"><p>ㄱ</p></th></tr></tbody></table>')).toEqual([]);
    expect(blockers('<table><tbody><tr><td headers="a"><p>ㄱ</p></td></tr></tbody></table>')).toContain('headers 속성');
  });
});
