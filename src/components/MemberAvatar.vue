<script setup lang="ts">
import { computed } from 'vue';
import { defaultNames } from '../../shared/band';

const props = defineProps<{ name: string }>();
// 头像和代表色随角色匹配，不能依赖后端按姓名返回的行号。
const character = computed(() => defaultNames.findIndex((name) => name === props.name));
</script>
<template>
  <span
    v-if="character >= 0"
    class="avatar portrait"
    :class="'character-' + character"
    aria-hidden="true"
  ></span>
  <span v-else class="avatar" aria-hidden="true">{{ name.slice(0, 1) }}</span>
</template>
