<script setup lang="ts">
/**
 * P01 홈 — 1차 "홈 최신글" + 납품 구성의 첫 화면(themes/index.ts HomeConfig: 메인 비주얼·주요 서비스 바로가기·최근 글 게시판·고객센터 안내).
 * 화면은 @hanui-cms/views HomeView. 없는 게시판은 건너뛰고, 불러오지 못한 게시판만 알린다.
 */
import { HomeView, type HomeBoardSection } from '@hanui-cms/views';
import { ApiError } from '@hanui-cms/api';
import { DEFAULT_HOME } from '~/themes';

const site = useSite();
const home = useTheme().home ?? DEFAULT_HOME;
setPageTitle('홈');
useHead({ title: site.name });
const api = usePublicApi();

const { data: boards } = await useAsyncData('home-recent', async () => {
  const known = await api.listBoards().catch(() => null);
  const sections = await Promise.all(
    home.recentBoards.map(async (key): Promise<HomeBoardSection | null> => {
      const info = known?.find((b) => b.key === key);
      if (known && !info) return null; // 아직 만들지 않은 게시판
      try {
        const result = await api.listPosts(key, { size: home.recentSize ?? 5 });
        // 공개 목록 1쪽은 상단고정 글을 맨 위에 따로 붙인다(number 0) — 홈은 최신순만 보여 중복을 뺀다
        return { key, name: info?.name ?? key, items: result.items.filter((post) => post.number !== 0) };
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        return { key, name: info?.name ?? key, items: [], error: true };
      }
    })
  );
  return sections.filter((s): s is HomeBoardSection => !!s);
});
</script>

<template>
  <HomeView
    :site-name="site.name"
    :visual="home.visual"
    :quick-links="home.quickLinks"
    :boards="boards ?? []"
    :contacts="home.showContact ? site.contacts : []"
  />
</template>
