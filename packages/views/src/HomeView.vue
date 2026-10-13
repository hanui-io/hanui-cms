<script setup lang="ts">
/**
 * 홈 (P01) — 1차 "홈 최신글" + 납품 때 개발자가 정하는 첫 화면 구성(decisions.md 2026-10-13 · 첫 화면은 설정값으로).
 * 메인 비주얼(한 장, 자동 슬라이드 없음)·주요 서비스 바로가기·게시판 최근 글·고객센터 안내.
 * 관리자가 비주얼·배너·팝업을 바꾸는 기능은 2차(팝업레이어)에서 다룬다.
 */
import type { PublicPostSummary } from '@hanui-cms/api';
import { formatDate } from './format';

export interface HomeVisual {
  imageSrc: string;
  /** 이미지 안의 글자를 모두 옮긴 대체텍스트 (글자가 없으면 '') */
  imageAlt: string;
}

export interface HomeQuickLink {
  label: string;
  href: string;
  description?: string;
  /** 새 창 (다른 누리집) */
  external?: boolean;
}

export interface HomeBoardSection {
  key: string;
  name: string;
  items: PublicPostSummary[];
  /** 목록을 받지 못함 */
  error?: boolean;
}

export interface HomeViewProps {
  siteName: string;
  visual?: HomeVisual;
  quickLinks?: HomeQuickLink[];
  boards: HomeBoardSection[];
  /** 고객센터 안내 (사이트 설정의 대표전화·팩스) */
  contacts?: { title: string; note?: string }[];
}

withDefaults(defineProps<HomeViewProps>(), { quickLinks: () => [], contacts: () => [] });

const telOf = (title: string) => {
  const digits = title.match(/[\d-]{7,}/)?.[0];
  return title.startsWith('대표전화') && digits ? `tel:${digits.replace(/-/g, '')}` : '';
};
</script>

<template>
  <div class="cms-home">
    <h1 class="sr-only">{{ siteName }}</h1>

    <div v-if="visual" class="cms-home-visual">
      <img :src="visual.imageSrc" :alt="visual.imageAlt" />
    </div>

    <section v-if="quickLinks.length" class="cms-home-section" aria-labelledby="cms-home-quick">
      <h2 id="cms-home-quick" class="cms-home-title">주요 서비스 바로가기</h2>
      <ul class="cms-home-quick">
        <li v-for="link in quickLinks" :key="link.href">
          <a :href="link.href" v-bind="link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {}">
            <strong>{{ link.label }}<span v-if="link.external" class="sr-only"> (새 창)</span></strong>
            <span v-if="link.description">{{ link.description }}</span>
          </a>
        </li>
      </ul>
    </section>

    <div v-if="boards.length" class="cms-home-boards">
      <section v-for="board in boards" :key="board.key" class="cms-home-section" :aria-labelledby="`cms-home-board-${board.key}`">
        <div class="cms-home-board-head">
          <h2 :id="`cms-home-board-${board.key}`" class="cms-home-title">{{ board.name }}</h2>
          <a :href="`/board/${board.key}`" class="krds-btn small text">
            더보기<span class="sr-only"> {{ board.name }}</span> <i class="svg-icon ico-angle right" aria-hidden="true"></i>
          </a>
        </div>
        <p v-if="board.error">{{ board.name }}을(를) 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p>
        <ul v-else-if="board.items.length" class="cms-home-list">
          <li v-for="post in board.items" :key="post.id">
            <a :href="`/board/${board.key}/${post.id}`">{{ post.title }}</a>
            <span class="cms-home-date">{{ formatDate(post.publishedAt) }}</span>
          </li>
        </ul>
        <p v-else class="cms-home-empty">등록된 글이 없습니다.</p>
      </section>
    </div>

    <section v-if="contacts.length" class="cms-home-section cms-home-contact" aria-labelledby="cms-home-contact">
      <h2 id="cms-home-contact" class="cms-home-title">고객센터 안내</h2>
      <ul>
        <li v-for="c in contacts" :key="c.title">
          <a v-if="telOf(c.title)" :href="telOf(c.title)">{{ c.title }}</a>
          <span v-else>{{ c.title }}</span>
          <span v-if="c.note" class="cms-home-date"> {{ c.note }}</span>
        </li>
      </ul>
    </section>
  </div>
</template>
