import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import TextOnlyEditor from './TextOnlyEditor.vue';

const surfaceOf = (wrapper: ReturnType<typeof mount>) => wrapper.find('.admin-text-surface').element as HTMLElement;

/** 편집 영역의 글자를 바꾸고 input 이벤트를 보낸다 (브라우저의 입력 흉내) */
const typeInto = async (wrapper: ReturnType<typeof mount>, selector: string, text: string) => {
  const el = surfaceOf(wrapper).querySelector(selector)!;
  el.firstChild!.textContent = text;
  await wrapper.find('.admin-text-surface').trigger('input');
};

describe('TextOnlyEditor — 텍스트 수정', () => {
  it('텍스트 수정에서도 class 없는 표에 KRDS 틀을 입혀 보이고(공개 화면과 같은 모양), 저장 HTML에는 넣지 않는다', async () => {
    const html = '<table><tbody><tr><th>구분</th><th>일정</th></tr><tr><td>접수</td><td>11월</td></tr></tbody></table>';
    let saved = '';
    const wrapper = mount(TextOnlyEditor, { props: { modelValue: html, labelledby: 'x', 'onUpdate:modelValue': (v: string) => (saved = v) } });
    expect(surfaceOf(wrapper).querySelector('.krds-table-wrap > table.tbl.col.data')).not.toBeNull();
    const cell = surfaceOf(wrapper).querySelector('td')!;
    cell.textContent = '접수 기간';
    await surfaceOf(wrapper).dispatchEvent(new Event('input', { bubbles: true }));
    await wrapper.vm.$nextTick();
    expect(saved).toContain('접수 기간');
    expect(saved).not.toContain('krds-table-wrap');
    expect(saved).not.toContain('class=');
  });

  it('공개 모양(publicLook)으로 입힌 KRDS 표 틀은 내보낼 때 걷어낸다', async () => {
    const html = '<table><tbody><tr><th>구분</th><td>내용</td></tr></tbody></table>';
    const wrapper = mount(TextOnlyEditor, { props: { modelValue: html, labelledby: 'x', publicLook: true, getLatest: () => html } });
    expect(surfaceOf(wrapper).querySelector('.krds-table-wrap > table.tbl')).not.toBeNull();
    await typeInto(wrapper, 'td', '바뀐 내용');
    const emitted = wrapper.emitted('update:modelValue')!.at(-1)![0] as string;
    expect(emitted).toBe('<table><tbody><tr><th>구분</th><td>바뀐 내용</td></tr></tbody></table>');
  });

  it('SI 표(class 있음)는 손대지 않고, 원래 있던 draggable은 남긴다', async () => {
    const html = '<div class="krds-table-wrap"><table class="tbl row"><tbody><tr><td>a</td></tr></tbody></table></div><p><a href="/x" draggable="true">링크</a> <a href="/y">둘째</a></p>';
    const wrapper = mount(TextOnlyEditor, { props: { modelValue: html, labelledby: 'x', publicLook: true } });
    await typeInto(wrapper, 'td', 'b');
    const emitted = wrapper.emitted('update:modelValue')!.at(-1)![0] as string;
    expect(emitted).toBe(html.replace('<td>a</td>', '<td>b</td>'));
  });

  it('그사이 다른 편집기에서 원본이 바뀌었으면 내보내지 않고 최신으로 다시 그린다 (덮어쓰기 방지)', async () => {
    let latest = '<p>원래</p>';
    const wrapper = mount(TextOnlyEditor, { props: { modelValue: latest, labelledby: 'x', getLatest: () => latest } });
    latest = '<p>원래</p><p>소스에서 추가</p>';
    await typeInto(wrapper, 'p', '원래!');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    expect(surfaceOf(wrapper).innerHTML).toBe(latest);
  });

  it('내가 내보낸 값이 돌아오면 다시 그리지 않는다 (커서 유지)', async () => {
    let current = '<p>가</p>';
    const wrapper = mount(TextOnlyEditor, { props: { modelValue: current, labelledby: 'x', getLatest: (): string => current } });
    await typeInto(wrapper, 'p', '가나');
    const emitted = wrapper.emitted('update:modelValue')!.at(-1)![0] as string;
    current = emitted;
    const node = surfaceOf(wrapper).querySelector('p')!.firstChild;
    await wrapper.setProps({ modelValue: emitted });
    expect(surfaceOf(wrapper).querySelector('p')!.firstChild).toBe(node);
  });
});
