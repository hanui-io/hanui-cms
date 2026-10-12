import type { ContentIssue, ContentIssueRule } from '@hanui-cms/api';

/**
 * 같은 종류의 검사 결과 묶기 — 이미지 29개가 모두 같은 오류면 29줄 대신 한 줄로 보인다(읽기·화면낭독기 부담).
 * GROUP_MIN개 이상일 때만 묶고, 묶음 안에서 항목별 위치로 이동할 수 있게 원래 항목도 남긴다.
 */
export const GROUP_MIN = 3;

const GROUP_LABEL: Partial<Record<ContentIssueRule, (n: number) => string>> = {
  'image-external': (n) => `업로드하지 않은 이미지 ${n}개 — "이미지 가져오기"로 한 번에 바꾸거나(사이트에 같은 이름 이미지가 있으면 그 주소로) 파일을 올린 뒤 그 주소를 쓰세요.`,
  'image-alt-missing': (n) => `alt 속성이 없는 이미지 ${n}개 — 대체텍스트를 넣거나 꾸밈용이면 alt=""를 넣으세요.`,
  'image-alt-filename': (n) => `대체텍스트가 파일 이름인 이미지 ${n}개`,
  'image-alt-generic': (n) => `대체텍스트만으로 내용을 알 수 없는 이미지 ${n}개`,
  'table-no-header': (n) => `제목 셀(th)이 없는 표 ${n}개`,
  'table-no-caption': (n) => `표 제목(caption)이 없는 표 ${n}개`,
  'link-text-generic': (n) => `목적을 알 수 없는 링크 문구 ${n}개`,
  'link-new-window': (n) => `새 창 안내가 없는 링크 ${n}개`,
  'id-duplicate': (n) => `중복 id ${n}개`,
  'color-contrast': (n) => `글자색 대비가 낮은 글자 ${n}곳`,
};

export interface IssueGroup {
  rule: ContentIssueRule;
  severity: ContentIssue['severity'];
  /** 묶였으면 요약 문구, 하나면 원래 문구 */
  label: string;
  items: ContentIssue[];
  grouped: boolean;
}

export const groupIssues = (issues: ContentIssue[]): IssueGroup[] => {
  const order: string[] = [];
  const byKey = new Map<string, ContentIssue[]>();
  for (const issue of issues) {
    const key = `${issue.severity}:${issue.rule}`;
    if (!byKey.has(key)) {
      byKey.set(key, []);
      order.push(key);
    }
    byKey.get(key)!.push(issue);
  }
  return order.flatMap((key): IssueGroup[] => {
    const items = byKey.get(key)!;
    const first = items[0]!;
    if (items.length < GROUP_MIN) return items.map((issue) => ({ rule: issue.rule, severity: issue.severity, label: issue.message, items: [issue], grouped: false }));
    const label = GROUP_LABEL[first.rule]?.(items.length) ?? `같은 종류 문제 ${items.length}건 — 예: ${first.message}`;
    return [{ rule: first.rule, severity: first.severity, label, items, grouped: true }];
  });
};
