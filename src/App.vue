<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { useRegisterSW } from 'virtual:pwa-register/vue';
import { bootstrap, currentMember, notify, refreshBootstrap, toast } from './lib/state';
import { hasSession, isLocal, logout, messageOf } from './lib/api';
import AppIcon from './components/AppIcon.vue';
import MemberAvatar from './components/MemberAvatar.vue';
import LoginView from './views/LoginView.vue';
import { pagePaths } from '../shared/pages';

const loading = ref(true);
const error = ref('');
const leaving = ref(false);
const online = ref(navigator.onLine);
const { needRefresh, updateServiceWorker } = useRegisterSW();
const navigation = [
  { to: pagePaths.rehearsals, label: '集体排练', icon: 'calendar' },
  { to: pagePaths.practices, label: '个人练习', icon: 'music' },
  { to: pagePaths.statistics, label: '练习统计', icon: 'chart' },
];
async function initialize() {
  loading.value = true;
  error.value = '';
  try {
    if (await hasSession()) await refreshBootstrap();
  } catch (reason) {
    error.value = messageOf(reason);
  } finally {
    loading.value = false;
  }
}
async function leave() {
  leaving.value = true;
  try {
    await logout();
    bootstrap.value = null;
  } catch (reason) {
    notify(messageOf(reason));
  } finally {
    leaving.value = false;
  }
}
function expired() {
  bootstrap.value = null;
}
function updateOnline() {
  online.value = navigator.onLine;
}
onMounted(() => {
  void initialize();
  window.addEventListener('band:session-expired', expired);
  window.addEventListener('online', updateOnline);
  window.addEventListener('offline', updateOnline);
});
onUnmounted(() => {
  window.removeEventListener('band:session-expired', expired);
  window.removeEventListener('online', updateOnline);
  window.removeEventListener('offline', updateOnline);
});
</script>
<template>
  <div v-if="loading" class="startup">
    <span class="brand-mark"><AppIcon name="wave" :size="32" /></span>
    <p>正在打开排练室…</p>
  </div>
  <div v-else-if="error" class="startup">
    <AppIcon name="wave" :size="38" />
    <h1>暂时还没连接上</h1>
    <p class="error-message" role="alert">{{ error }}</p>
    <button class="button primary" @click="initialize">重新连接</button>
  </div>
  <LoginView v-else-if="!bootstrap" />
  <div v-else class="app-layout">
    <header class="topbar">
      <div class="topbar-inner">
        <a :href="pagePaths.rehearsals" class="brand">
          <span class="brand-mark"><AppIcon name="wave" :size="25" /></span>
          合拍<span class="brand-en">BAND JOURNAL</span>
        </a>
        <nav class="desktop-nav" aria-label="主导航">
          <RouterLink v-for="item in navigation" :key="item.to" :to="item.to">
            <AppIcon :name="item.icon" :size="19" />{{ item.label }}
          </RouterLink>
        </nav>
        <div class="topbar-right">
          <span class="connection-label"
            ><i class="status-dot" :class="{ offline: !online }"></i
            >{{ !online ? '已离线' : isLocal ? '本地体验' : '在线' }}</span
          >
          <MemberAvatar v-if="currentMember" :name="currentMember.displayName" />
          <span class="user-name">{{ currentMember?.displayName }}</span>
          <button
            class="icon-button"
            :disabled="leaving"
            aria-label="退出登录"
            title="退出登录"
            @click="leave"
          >
            <AppIcon name="logout" :size="18" />
          </button>
        </div>
      </div>
    </header>
    <div v-if="!online" class="offline-banner" role="status">当前已离线，联网后才能保存打卡。</div>
    <div v-if="needRefresh" class="update-banner" role="status">
      新版本已准备好，请先保存正在编辑的内容。<button
        class="text-button"
        @click="updateServiceWorker(true)"
      >
        刷新应用
      </button>
    </div>
    <main class="page-content"><RouterView /></main>
    <nav class="mobile-nav" aria-label="手机导航">
      <RouterLink v-for="item in navigation" :key="item.to" :to="item.to"
        ><AppIcon :name="item.icon" :size="21" /><span>{{ item.label }}</span></RouterLink
      >
    </nav>
  </div>
  <div v-if="toast" class="toast" role="status"><AppIcon name="check" :size="18" />{{ toast }}</div>
</template>
