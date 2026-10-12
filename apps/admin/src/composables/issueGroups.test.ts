import { describe, expect, it } from 'vitest';
import type { ContentIssue } from '@hanui-cms/api';
import { groupIssues } from './issueGroups';

const issue = (rule: ContentIssue['rule'], n: number, severity: ContentIssue['severity'] = 'error'): ContentIssue => ({
  rule,
  severity,
  message: `${rule} ${n}`,
  path: [n],
  snippet: '<img>',
});

describe('검사 결과 묶기', () => {
  it('같은 종류가 3개 이상이면 한 줄로 묶고 항목은 안에 남긴다', () => {
    const issues = Array.from({ length: 29 }, (_, i) => issue('image-external', i));
    const groups = groupIssues([issue('heading-skip', 0), ...issues]);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ rule: 'heading-skip', grouped: false, label: 'heading-skip 0' });
    expect(groups[1]).toMatchObject({ rule: 'image-external', grouped: true });
    expect(groups[1]!.label).toContain('업로드하지 않은 이미지 29개');
    expect(groups[1]!.items).toHaveLength(29);
  });

  it('2개 이하는 그대로, 같은 규칙이라도 고칠 항목과 권고는 따로', () => {
    const groups = groupIssues([issue('link-new-window', 1, 'warning'), issue('link-new-window', 2, 'warning'), issue('image-alt-long', 3, 'warning')]);
    expect(groups.map((g) => g.grouped)).toEqual([false, false, false]);
  });
});
