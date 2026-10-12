import { describe, expect, it } from 'vitest';
import { applyAutoFix, planAutoFix } from './autoFix';

describe('자동 고치기', () => {
  it('고칠 것이 없으면 목록이 비고 본문도 그대로다', () => {
    const html = '<h3>소개</h3><p><a href="/a">안내</a></p>';
    expect(planAutoFix(html)).toEqual([]);
    expect(applyAutoFix(html).html).toBe(html);
  });

  it('h1은 본문 제목(h3)으로, 빈 제목은 지우고, 속성과 내용은 남긴다', () => {
    const { html, changes } = applyAutoFix('<h1 class="tit" id="top">기관 소개</h1><h4> </h4><p>본문</p>');
    expect(html).toContain('<h3 class="tit" id="top">기관 소개</h3>');
    expect(html).not.toContain('<h4>');
    expect(changes.map((c) => [c.kind, c.count])).toEqual([
      ['heading-h1', 1],
      ['heading-empty', 1],
      ['heading-shift', 1],
    ]);
  });

  it('예약 id는 이름을 바꾸고 본문 안 #링크·aria 참조도 함께 바꾸며, 겹치는 id는 두 번째부터 번호를 붙인다', () => {
    const { html } = applyAutoFix(
      '<a href="#container">이동</a><div id="container" aria-labelledby="t"><p id="t">제목</p></div><p id="t">또</p><p id="t">또또</p>'
    );
    expect(html).toContain('<a href="#c-container">');
    expect(html).toContain('id="c-container"');
    expect(html.match(/id="t"/g)).toHaveLength(1);
    expect(html).toContain('id="t-2"');
    expect(html).toContain('id="t-3"');
  });

  it('새 창 링크에 화면낭독기용 안내를 넣고, 이미 안내가 있으면 두지 않는다', () => {
    const { html, changes } = applyAutoFix('<p><a href="https://a.example" target="_blank">누리집</a> <a href="/b" target="_blank" title="새 창">둘</a></p>');
    expect(html).toContain('누리집<span class="sr-only">(새 창)</span></a>');
    expect(changes).toEqual([{ kind: 'link-new-window', count: 1, label: expect.stringContaining('1개') }]);
  });

  it('표 머리 행 th는 col, 본문 행 첫 칸 th는 row, 이미 있는 scope는 그대로', () => {
    const { html } = applyAutoFix(
      '<table><thead><tr><th>구분</th><th scope="colgroup">값</th></tr></thead><tbody><tr><th>가</th><td>1</td></tr></tbody></table>'
    );
    expect(html).toContain('<th scope="col">구분</th>');
    expect(html).toContain('<th scope="colgroup">값</th>');
    expect(html).toContain('<th scope="row">가</th>');
  });

  it('본문 제목이 h3부터 시작하게 모두 같은 만큼 옮긴다 (h2부터면 내리고, h4부터면 올림 — 단계 관계 유지)', () => {
    const { html, changes } = applyAutoFix('<h2 class="tit_square">연혁</h2><h3>2014년</h3><p>가</p><h2>조직도</h2>');
    expect(html).toBe('<h3 class="tit_square">연혁</h3>\n<h4>2014년</h4>\n<p>가</p>\n<h3>조직도</h3>');
    expect(changes).toEqual([{ kind: 'heading-shift', count: 3, label: expect.stringContaining('h3부터') }]);
    expect(applyAutoFix('<h4>가</h4><h5>나</h5>').html).toBe('<h3>가</h3>\n<h4>나</h4>');
    expect(planAutoFix('<h3>가</h3><h5>나</h5>')).toEqual([]);
  });
});
