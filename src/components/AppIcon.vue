<script setup lang="ts">
withDefaults(defineProps<{ name: string; size?: number }>(), { size: 20 });
const paths: Record<string, string[]> = {
  wave: ['M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4'],
  clock: ['M12 8v5l3 2', 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z'],
  calendar: [
    'M8 2v4m8-4v4M3 10h18',
    'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
    'm8 16 3 3 5-6',
  ],
  music: [
    'M9 18V5l12-2v13M9 9l12-2',
    'M9 18c0 1.7-1.8 3-4 3s-3-1-3-2.5S3.8 16 6 16c1.1 0 2.2.3 3 1M21 16c0 1.7-1.8 3-4 3s-3-1-3-2.5 1.8-2.5 4-2.5c1.1 0 2.2.3 3 1',
  ],
  chart: ['M4 20h17M7 16V9m6 7V4m6 12v-5'],
  members: [
    'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12.5 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM16 3.5a4 4 0 0 1 0 7.5m1 3.3c3 .6 5 2.1 5 5V21',
  ],
  minus: ['M5 12h14'],
  plus: ['M12 5v14M5 12h14'],
  close: ['m6 6 12 12M6 18 18 6'],
  arrow: ['m9 5 7 7-7 7'],
  check: ['m5 12 4 4L19 6'],
  refresh: ['M20 7v5h-5M4 17v-5h5', 'M6.1 7a7 7 0 0 1 11.6-2L20 8M4 16l2.3 3A7 7 0 0 0 18 17'],
  logout: ['M9 4H5v16h4M13 8l4 4-4 4M9 12h12'],
  edit: ['m16 3 5 5L9 20H4v-5L16 3ZM14 5l5 5'],
  leaf: ['M20 3C8 2 3 7 4 14a6 6 0 0 0 10 5c5-4 6-10 6-16ZM4 21 15 10'],
};
</script>
<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path v-for="(path, index) in paths[name] || paths.music" :key="index" :d="path" />
  </svg>
</template>
