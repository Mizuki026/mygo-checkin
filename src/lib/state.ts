import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { Bootstrap } from '../../shared/contracts';
import { api } from './api';

export const bootstrap = ref<Bootstrap | null>(null);
export const currentMember = computed(() => bootstrap.value?.currentMember);
export const members = computed(() => bootstrap.value?.members ?? []);
export const songs = computed(() => bootstrap.value?.songs ?? []);
export const today = computed(() => bootstrap.value?.today ?? '');
export const toast = ref('');
let toastTimer: ReturnType<typeof setTimeout>;
export function notify(message: string) {
  toast.value = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.value = '';
  }, 3500);
}
export async function refreshBootstrap() {
  bootstrap.value = await api<Bootstrap>('bootstrap');
}
export function nameOf(id: string) {
  return members.value.find((member) => member.id === id)?.displayName ?? '成员';
}
export function dateLabel(date: string) {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'Asia/Shanghai',
  }).format(new Date(`${date}T00:00:00+08:00`));
}
export function useRefresh(load: () => Promise<void>) {
  const refresh = () => {
    if (document.visibilityState === 'visible') void load();
  };
  onMounted(() => {
    void load();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
  });
  onUnmounted(() => {
    window.removeEventListener('focus', refresh);
    document.removeEventListener('visibilitychange', refresh);
  });
}
