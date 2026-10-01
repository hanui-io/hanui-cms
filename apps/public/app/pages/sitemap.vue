<script setup lang="ts">
/** P09 사이트맵 — 공개 메뉴와 이용 안내(정책) 링크로 자동 구성한다 (F01) */
const site = useSite();
setPageTitle('사이트맵');
</script>

<template>
  <section class="cms-sitemap">
    <h1 class="cms-page-title">사이트맵</h1>
    <div class="cms-sitemap-groups">
      <section v-for="(group, gi) in site.menu" :key="group.label" class="cms-sitemap-group" :aria-labelledby="`sitemap-g${gi}`">
        <h2 :id="`sitemap-g${gi}`" class="cms-sitemap-title">
          <NuxtLink v-if="group.path" :to="group.path">{{ group.label }}</NuxtLink>
          <template v-else>{{ group.label }}</template>
        </h2>
        <ul v-if="group.children?.length">
          <li v-for="item in group.children" :key="item.label">
            <NuxtLink v-if="item.path" :to="item.path">{{ item.label }}</NuxtLink>
            <span v-else>{{ item.label }}</span>
            <ul v-if="item.children?.length">
              <li v-for="sub in item.children" :key="sub.label">
                <NuxtLink v-if="sub.path" :to="sub.path">{{ sub.label }}</NuxtLink>
                <span v-else>{{ sub.label }}</span>
              </li>
            </ul>
          </li>
        </ul>
      </section>
      <section class="cms-sitemap-group" aria-labelledby="sitemap-policy">
        <h2 id="sitemap-policy" class="cms-sitemap-title">이용 안내</h2>
        <ul>
          <li v-for="policy in site.policies" :key="policy.href">
            <NuxtLink :to="policy.href">{{ policy.label }}</NuxtLink>
          </li>
        </ul>
      </section>
    </div>
  </section>
</template>

<style scoped>
.cms-sitemap-groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(24rem, 1fr));
  gap: var(--krds-pc-gap-layout-text-text-large);
}
.cms-sitemap-title {
  padding-bottom: var(--krds-gap-3);
  margin-bottom: var(--krds-gap-3);
  border-bottom: 0.2rem solid var(--krds-light-color-border-gray-dark, var(--krds-light-color-divider-gray));
  font-size: var(--krds-pc-font-size-heading-small);
  font-weight: var(--krds-font-weight-bold);
}
.cms-sitemap-group li {
  padding: var(--krds-gap-2) 0;
}
.cms-sitemap-group li ul {
  padding-left: var(--krds-gap-5);
}
.cms-sitemap-group a {
  color: inherit;
}
.cms-sitemap-group a:hover {
  text-decoration: underline;
}
</style>
