<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import { useRegisterSW } from 'virtual:pwa-register/vue';
import { bootstrap, currentMember, notify, refreshBootstrap, toast } from './lib/state';
import { hasSession, isLocal, logout, messageOf } from './lib/api';
import AppIcon from './components/AppIcon.vue';
import LoginView from './views/LoginView.vue';

const loading = ref(true);
const error = ref('');
const leaving = ref(false);
const online = ref(navigator.onLine);
const { needRefresh, updateServiceWorker } = useRegisterSW();
const navigation = [
  { to: '/rehearsals', label: '集体排练', icon: 'calendar' },
  { to: '/practices', label: '个人练习', icon: 'music' },
  { to: '/statistics', label: '练习统计', icon: 'chart' },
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
    <aside class="sidebar">
      <a href="/rehearsals" class="brand"
        ><span class="brand-mark"><AppIcon name="wave" :size="25" /></span
        ><span>合拍<span class="brand-en">BAND JOURNAL</span></span></a
      >
      <p class="sidebar-caption">我们的排练室</p>
      <nav aria-label="主导航">
        <RouterLink v-for="item in navigation" :key="item.to" :to="item.to"
          ><AppIcon :name="item.icon" /><span>{{ item.label }}</span
          ><span class="nav-indicator"></span
        ></RouterLink>
      </nav>
      <div class="sidebar-bottom">
        <div class="sidebar-quote">音乐是日常，<br />也是一起的远方。</div>
        <span class="small muted">FIVE PEOPLE. ONE SOUND.</span>
      </div>
    </aside>
    <div class="workspace">
      <header class="topbar">
        <a class="mobile-brand" href="/rehearsals"
          ><span class="brand-mark"><AppIcon name="wave" :size="22" /></span>合拍</a
        ><span class="topbar-caption">把每一拍，练成默契。</span>
        <div class="topbar-right">
          <span class="connection-label"
            ><i class="status-dot" :class="{ offline: !online }"></i
            >{{ !online ? '已离线' : isLocal ? '本地体验' : '在线' }}</span
          ><span class="user-avatar">{{ currentMember?.displayName.slice(0, 1) }}</span
          ><span class="user-name">{{ currentMember?.displayName }}</span
          ><button class="icon-button" :disabled="leaving" aria-label="退出登录" @click="leave">
            <AppIcon name="logout" :size="18" />
          </button>
        </div>
      </header>
      <div v-if="!online" class="offline-banner" role="status">
        当前已离线，联网后才能保存打卡。
      </div>
      <div v-if="needRefresh" class="update-banner" role="status">
        新版本已准备好，请先保存正在编辑的内容。<button
          class="text-button"
          @click="updateServiceWorker(true)"
        >
          刷新应用
        </button>
      </div>
      <main class="page-content"><RouterView /></main>
      <footer class="page-footer">
        <span>一点一滴，都会成为好声音。</span
        ><span>KEEP THE BAND GOING <AppIcon name="wave" :size="15" /></span>
      </footer>
    </div>
    <nav class="mobile-nav" aria-label="手机导航">
      <RouterLink v-for="item in navigation" :key="item.to" :to="item.to"
        ><AppIcon :name="item.icon" :size="21" /><span>{{ item.label }}</span></RouterLink
      >
    </nav>
  </div>
  <div v-if="toast" class="toast" role="status"><AppIcon name="check" :size="18" />{{ toast }}</div>
</template>
