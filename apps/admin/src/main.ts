import { createApp } from 'vue';
import '@hanui/vue/styles.css';
import '@hanui-cms/views/views.css';
// 제품 기본 본문 CSS — 미리보기가 공개 화면과 같은 모양이 되게 (기관이 올린 본문 CSS는 아래 loadSiteCssLink)
import '@hanui-cms/site-config/site.css';
import './assets/admin.css';
import App from './App.vue';
import { createAdminRouter } from './router';
import { loadSiteCssLink } from './composables/siteCssLink';

createApp(App).use(createAdminRouter()).mount('#app');
void loadSiteCssLink();
