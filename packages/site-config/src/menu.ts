import type {
  BreadcrumbItem,
  MainMenuItem,
  MainMenuSub,
  MobileMenuNode,
  SideNavNode,
} from '@hanui/vue';
import type { MenuNode } from './types';

/** 경로가 메뉴 노드와 일치하는지 — 상세 화면(/board/notices/12)은 목록(/board/notices)에 속한다 */
export const matchesPath = (nodePath: string | undefined, currentPath: string) => {
  if (!nodePath || /^https?:/.test(nodePath)) return false;
  if (nodePath === '/') return currentPath === '/';
  return currentPath === nodePath || currentPath.startsWith(`${nodePath}/`);
};

/**
 * 현재 경로까지의 메뉴 경로(1depth → 해당 노드). 가장 깊게 일치하는 노드를 찾는다.
 * 같은 깊이면 더 구체적인(긴) 경로가 이긴다 — /business/startup은 "사업 목록(/business)"보다 "창업 지원 사업" 항목.
 */
export const findTrail = (menu: MenuNode[], currentPath: string): MenuNode[] => {
  let best: MenuNode[] = [];
  const pathLength = (trail: MenuNode[]) => trail[trail.length - 1]?.path?.length ?? 0;
  const walk = (nodes: MenuNode[], trail: MenuNode[]) => {
    for (const node of nodes) {
      const next = [...trail, node];
      const better =
        next.length > best.length || (next.length === best.length && pathLength(next) > pathLength(best));
      if (matchesPath(node.path, currentPath) && better) best = next;
      if (node.children) walk(node.children, next);
    }
  };
  walk(menu, []);
  return best;
};

const isLeaf = (node: MenuNode) => !node.children?.length;
const inTrail = (node: MenuNode, trail: MenuNode[]) => trail.includes(node);
const isCurrent = (node: MenuNode, trail: MenuNode[]) => trail[trail.length - 1] === node;

/** PC 주메뉴 (MainMenu items) */
export const toMainMenu = (menu: MenuNode[], currentPath: string): MainMenuItem[] => {
  const trail = findTrail(menu, currentPath);
  return menu.map<MainMenuItem>((d1) => {
    const selected = inTrail(d1, trail);
    if (isLeaf(d1)) return { label: d1.label, href: d1.path, selected };
    const children = d1.children ?? [];
    // 2depth가 모두 링크면 왼쪽 목록 없는 단일 목록(single-list)
    if (children.every(isLeaf)) {
      return {
        label: d1.label,
        selected,
        list: {
          label: d1.label,
          layout: 'between',
          items: children.map((d2) => ({
            label: d2.label,
            href: d2.path ?? '#',
            external: d2.external,
            active: isCurrent(d2, trail),
          })),
        },
      };
    }
    return {
      label: d1.label,
      selected,
      children: children.map<MainMenuSub>((d2) =>
        isLeaf(d2)
          ? { label: d2.label, href: d2.path, external: d2.external }
          : {
              label: d2.label,
              href: d2.path,
              items: (d2.children ?? []).map((d3) => ({
                label: d3.label,
                href: d3.path ?? '#',
                external: d3.external,
                active: isCurrent(d3, trail),
              })),
            }
      ),
    };
  });
};

/** 모바일 전체메뉴 (MobileMenu items) */
export const toMobileMenu = (menu: MenuNode[], currentPath: string): MobileMenuNode[] => {
  const trail = findTrail(menu, currentPath);
  const map = (node: MenuNode): MobileMenuNode => ({
    label: node.label,
    href: node.path,
    external: node.external,
    selected: isCurrent(node, trail),
    children: node.children?.map(map),
  });
  // 모바일 1depth는 탭이므로 하위가 없는 1depth는 자기 자신을 하위 링크로 둔다
  return menu.map((d1) =>
    isLeaf(d1) ? { label: d1.label, children: [map(d1)] } : map(d1)
  );
};

/** 사이드 메뉴 — 현재 경로가 속한 1depth 구역. 구역이 없거나 하위가 없으면 null */
export const toSideNav = (
  menu: MenuNode[],
  currentPath: string
): { title: string; items: SideNavNode[] } | null => {
  const trail = findTrail(menu, currentPath);
  const section = trail[0];
  if (!section?.children?.length) return null;
  const map = (node: MenuNode): SideNavNode => ({
    label: node.label,
    href: node.path,
    external: node.external,
    selected: isCurrent(node, trail),
    children: node.children?.map(map),
  });
  return { title: section.label, items: section.children.map(map) };
};

/**
 * 현재 위치 (Breadcrumb items). 홈 → 메뉴 경로 → extra, 마지막은 링크 없음.
 * extra: 메뉴에 없는 단계 — 상세 글 제목(문자열) 또는 [게시판, 글 제목]처럼 여러 항목
 */
export const toBreadcrumb = (
  menu: MenuNode[],
  currentPath: string,
  extra?: string | BreadcrumbItem[]
): BreadcrumbItem[] => {
  const trail = findTrail(menu, currentPath);
  const items: BreadcrumbItem[] = [
    { label: '홈', href: '/' },
    ...trail.map((node) => ({ label: node.label, href: node.path })),
  ];
  if (typeof extra === 'string') items.push({ label: extra });
  else if (extra) items.push(...extra.map((item) => ({ ...item })));
  const last = items[items.length - 1];
  if (last) delete last.href;
  return items;
};
