<script setup lang="ts">
/**
 * 고정 페이지 본문 (P02 기관 소개·P03 오시는 길·P04 사업 목록·P08 정책) — 공개 앱과 관리자 미리보기(M05)가 함께 쓴다.
 * 템플릿별 칸: 오시는 길은 주소·대표전화·지도 링크(새 창), 사업 목록은 게시 중인 하위 사업 링크를 본문 아래에 보여 준다.
 * 본문 HTML은 서버에서 허용 태그만 남긴 값이어야 한다 (v-html).
 */
import { computed } from 'vue';
import type { PublicPage } from '@hanui-cms/api';
import AttachmentList from './AttachmentList.vue';
import { toKrdsBody } from './format';

export interface PageViewProps {
  page: PublicPage;
  /** 제목 태그 — 관리자 미리보기처럼 페이지에 다른 h1이 있으면 'h2' */
  titleTag?: 'h1' | 'h2';
  /** 하위 페이지를 링크로 보여 줄지 (미리보기에서는 공개 주소로 이동하지 않게 끈다) */
  linkChildren?: boolean;
}

const props = withDefaults(defineProps<PageViewProps>(), { titleTag: 'h1', linkChildren: true });

const body = computed(() => toKrdsBody(props.page.bodyHtml));
const field = (key: string) => props.page.fields[key]?.trim() ?? '';
const telHref = computed(() => `tel:${field('phone').replace(/[^0-9]/g, '')}`);
const isLocation = computed(() => props.page.template === 'location');
const isIndex = computed(() => props.page.template === 'business-index');
/** 하위 목록 제목은 페이지 제목보다 한 단계 아래 */
/** 하위 페이지 목록 제목 — 본문 구역 제목과 같은 단계(h3, h2는 사이드 메뉴 제목) */
const sectionTag = 'h3';
</script>

<template>
  <article class="cms-static">
    <component :is="titleTag" class="cms-page-title">{{ page.title }}</component>

    <dl v-if="isLocation && (field('address') || field('phone') || field('mapUrl'))" class="cms-location">
      <div v-if="field('address')" class="cms-location-row">
        <dt>주소</dt>
        <dd>{{ field('address') }}</dd>
      </div>
      <div v-if="field('phone')" class="cms-location-row">
        <dt>대표전화</dt>
        <dd><a :href="telHref">{{ field('phone') }}</a></dd>
      </div>
      <div v-if="field('mapUrl')" class="cms-location-row">
        <dt>지도</dt>
        <dd>
          <a :href="field('mapUrl')" class="krds-btn medium text" target="_blank" rel="noopener noreferrer">
            지도에서 위치 보기<span class="sr-only">(새 창)</span>
            <i class="svg-icon ico-go" aria-hidden="true"></i>
          </a>
        </dd>
      </div>
    </dl>

    <!-- eslint-disable-next-line vue/no-v-html -- 서버에서 허용 태그만 남긴 본문 -->
    <div v-if="body" class="cms-body-frame"><div class="cms-post-body cms-static-body" v-html="body"></div></div>

    <section v-if="isIndex" class="cms-children" aria-labelledby="cms-children-title">
      <component :is="sectionTag" id="cms-children-title" class="cms-children-title">사업 안내</component>
      <ul v-if="page.children.length" class="cms-children-list">
        <li v-for="child in page.children" :key="child.path">
          <a v-if="linkChildren" :href="`/${child.path}`" class="krds-btn medium text">
            {{ child.title }}<i class="svg-icon ico-angle right" aria-hidden="true"></i>
          </a>
          <span v-else>{{ child.title }}</span>
        </li>
      </ul>
      <p v-else class="cms-children-empty">현재 안내 중인 사업이 없습니다.</p>
    </section>

    <AttachmentList :files="page.attachments" />
  </article>
</template>
