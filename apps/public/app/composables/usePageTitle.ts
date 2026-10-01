/** 문서 제목을 "제목 | 기관명"으로 정한다. 현재 위치(Breadcrumb)는 메뉴에서 만들고, 글 상세는 레이아웃 prop으로 넘긴다 */
export const setPageTitle = (title: string) => {
  const site = useSite();
  useHead({ title: `${title} | ${site.name}` });
};
