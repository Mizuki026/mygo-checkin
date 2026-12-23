import { createApp } from 'vue';
import { createRouter, createWebHistory } from 'vue-router';
import App from './App.vue';
import RehearsalsView from './views/RehearsalsView.vue';
import PracticesView from './views/PracticesView.vue';
import StatisticsView from './views/StatisticsView.vue';
import { pagePaths } from '../shared/pages';
import './style.css';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: pagePaths.rehearsals },
    { path: pagePaths.rehearsals, component: RehearsalsView },
    { path: pagePaths.practices, component: PracticesView },
    { path: pagePaths.statistics, component: StatisticsView },
    { path: '/:pathMatch(.*)*', redirect: pagePaths.rehearsals },
  ],
});
createApp(App).use(router).mount('#app');
