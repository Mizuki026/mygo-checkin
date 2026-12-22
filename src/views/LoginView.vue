<script setup lang="ts">
import { ref } from 'vue';
import { isLocal, login, messageOf } from '../lib/api';
import { refreshBootstrap } from '../lib/state';
import AppIcon from '../components/AppIcon.vue';
import BandBanner from '../components/BandBanner.vue';
import DemoMembers from '../components/DemoMembers.vue';

// 在脚本中判断构建模式，正式包即可移除整个体验账号组件。
const LocalPicker = isLocal ? DemoMembers : null;
const username = ref('');
const password = ref('');
const busy = ref(false);
const error = ref('');
function choose(account: string, secret: string) {
  username.value = account;
  password.value = secret;
  error.value = '';
}
async function submit() {
  busy.value = true;
  error.value = '';
  try {
    await login(username.value.trim(), password.value);
    await refreshBootstrap();
  } catch (reason) {
    error.value = messageOf(reason);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <main class="login-page">
    <div class="brand">
      <span class="brand-mark"><AppIcon name="wave" :size="25" /></span>
      合拍<span class="brand-en">BAND JOURNAL</span>
    </div>
    <section class="login-card">
      <BandBanner />
      <div class="login-body">
        <h1>回到我们的排练室</h1>
        <LocalPicker v-if="LocalPicker" :username="username" :busy="busy" @choose="choose" />
        <form @submit.prevent="submit">
          <label class="field"
            >账号<input
              v-model="username"
              autocomplete="username"
              placeholder="请输入账号"
              required
              :disabled="busy" /></label
          ><label class="field"
            >密码<input
              v-model="password"
              type="password"
              autocomplete="current-password"
              placeholder="请输入密码"
              required
              :disabled="busy"
          /></label>
          <p v-if="error" class="error-message" role="alert">{{ error }}</p>
          <button class="button primary login-submit" type="submit" :disabled="busy">
            {{ busy ? '正在进入…' : '进入排练室' }}<AppIcon name="arrow" :size="18" />
          </button>
        </form>
        <p v-if="isLocal" class="login-footnote">数据保存在当前电脑，重启后记录仍会保留。</p>
      </div>
    </section>
  </main>
</template>
