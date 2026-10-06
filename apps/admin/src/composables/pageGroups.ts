import type { AdminPageSummary, PostStatus } from '@hanui-cms/api';

/**
 * 페이지 목록 묶기 — 공개 사이트 메뉴 분류대로 묶고(서버가 menuGroup을 계산), 메뉴에 없는 페이지는 마지막 묶음.
 * 묶음 안에서는 실제 상위 페이지가 있을 때만 하위로 들여 쓰고(주소 모양이 아님), 하위는 상위 바로 아래.
 */
export interface PageRow {
  page: AdminPageSummary;
  depth: number;
  parentTitle: string;
}
export interface PageGroup {
  key: string;
  label: string;
  rows: PageRow[];
}

export const NO_MENU_KEY = '__none';
export const NO_MENU_LABEL = '메뉴에 연결되지 않은 페이지';

export interface PageFilter {
  q: string;
  status: PostStatus | '';
}

const matches = (p: AdminPageSummary, f: PageFilter) => {
  const q = f.q.trim().toLowerCase();
  return (!q || p.title.toLowerCase().includes(q) || p.path.includes(q.replace(/^\/+/, ''))) && (!f.status || p.status === f.status);
};

export const groupPages = (pages: AdminPageSummary[], filter: PageFilter = { q: '', status: '' }): PageGroup[] => {
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const parentOf = (p: AdminPageSummary) => {
    const parts = p.path.split('/');
    for (let n = parts.length - 1; n > 0; n--) {
      const parent = byPath.get(parts.slice(0, n).join('/'));
      if (parent) return parent;
    }
    return null;
  };
  const groups = new Map<string, { label: string; order: number; pages: AdminPageSummary[] }>();
  for (const p of [...pages].sort((a, b) => a.id - b.id)) {
    const key = p.menuGroup?.id ?? NO_MENU_KEY;
    const g = groups.get(key) ?? { label: p.menuGroup?.label ?? NO_MENU_LABEL, order: p.menuGroup?.order ?? Number.MAX_SAFE_INTEGER, pages: [] };
    g.pages.push(p);
    groups.set(key, g);
  }
  return [...groups.entries()]
    .sort((a, b) => a[1].order - b[1].order)
    .map(([key, g]) => {
      const inGroup = new Set(g.pages.map((p) => p.id));
      const children = new Map<number | null, AdminPageSummary[]>();
      for (const p of g.pages) {
        const parent = parentOf(p);
        const k = parent && inGroup.has(parent.id) ? parent.id : null;
        children.set(k, [...(children.get(k) ?? []), p]);
      }
      const rows: PageRow[] = [];
      const walk = (parent: AdminPageSummary | null, depth: number) => {
        for (const page of children.get(parent?.id ?? null) ?? []) {
          rows.push({ page, depth: Math.min(depth, 2), parentTitle: parent?.title ?? '' });
          walk(page, depth + 1);
        }
      };
      walk(null, 0);
      return { key, label: g.label, rows: rows.filter((r) => matches(r.page, filter)) };
    })
    .filter((g) => g.rows.length);
};
