import { createApp } from 'vue';
import '@hanui/vue/styles.css';
import '@hanui-cms/views/views.css';
// 사이트 전용 본문 CSS — 미리보기가 공개 화면과 같은 모양이 되게
import '@hanui-cms/site-config/site.css';
import './assets/admin.css';
import App from './App.vue';
import { createAdminRouter } from './router';

createApp(App).use(createAdminRouter()).mount('#app');
