import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import App from './App.vue';
import RehearsalsView from './views/RehearsalsView.vue';
import PracticesView from './views/PracticesView.vue';
import StatisticsView from './views/StatisticsView.vue';
import './style.css';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/rehearsals' },
    { path: '/rehearsals', component: RehearsalsView },
    { path: '/practices', component: PracticesView },
    { path: '/statistics', component: StatisticsView },
    { path: '/:pathMatch(.*)*', redirect: '/rehearsals' },
  ],
});
createApp(App).use(router).mount('#app');
