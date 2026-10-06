import { createApp } from 'vue';
import '@hanui/vue/styles.css';
import '@hanui-cms/views/views.css';
// 사이트 전용 본문 CSS — 미리보기가 공개 화면과 같은 모양이 되게
import '@hanui-cms/site-config/site.css';
import './assets/admin.css';
import App from './App.vue';
import { loadThemeContentCss } from './composables/themeContent';
import { createAdminRouter } from './router';

// 공개 사이트 테마의 고유 본문 블록 CSS — 미리보기가 공개 화면과 같게
loadThemeContentCss();

createApp(App).use(createAdminRouter()).mount('#app');
