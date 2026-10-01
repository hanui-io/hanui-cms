import { createApp } from 'vue';
import '@hanui/vue/styles.css';
import '@hanui-cms/views/views.css';
import './assets/admin.css';
import App from './App.vue';
import { createAdminRouter } from './router';

createApp(App).use(createAdminRouter()).mount('#app');
