<script setup lang="ts">
import { defaultNames } from '../../shared/band';
import MemberAvatar from './MemberAvatar.vue';
defineProps<{ username: string; busy: boolean }>();
const emit = defineEmits<{ choose: [username: string, password: string] }>();
function choose(index: number) {
  emit('choose', `member${index + 1}`, `BandLocal!0${index + 1}`);
}
</script>
<template>
  <div class="demo-accounts">
    <p class="demo-title">
      <span><i class="status-dot"></i>本地体验</span>选择成员，自动填写账号和密码
    </p>
    <div class="demo-members">
      <button
        v-for="(name, index) in defaultNames"
        :key="name"
        type="button"
        :aria-label="`使用${name}的体验账号`"
        :aria-pressed="username === 'member' + (index + 1)"
        :disabled="busy"
        @click="choose(index)"
      >
        <MemberAvatar :name="name" />
        {{ name }}
      </button>
    </div>
  </div>
</template>
