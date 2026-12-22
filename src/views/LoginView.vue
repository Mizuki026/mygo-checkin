<script setup lang="ts">
import { defaultNames as accounts } from '../../shared/band';
import { ref } from 'vue';
import { isLocal, login, messageOf } from '../lib/api';
import { refreshBootstrap } from '../lib/state';
import AppIcon from '../components/AppIcon.vue';
const username = ref('');
const password = ref('');
const busy = ref(false);
const error = ref('');
function choose(index: number) {
  username.value = `member${index + 1}`;
  password.value = `BandLocal!0${index + 1}`;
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
    <div class="login-brand">
      <span class="brand-mark"><AppIcon name="wave" :size="28" /></span
      ><span>合拍<span class="brand-en">BAND JOURNAL</span></span>
    </div>
    <section class="login-story">
      <p class="eyebrow">FIVE PEOPLE. ONE SOUND.</p>
      <h1>每次合奏，<br />都值得<span>被记住。</span></h1>
      <p>一起练过的歌，各自积累的日常。<br />在这里，留下乐队前进的每一拍。</p>
      <div class="cassette" aria-hidden="true">
        <div class="cassette-label">
          <span>SIDE A / PRACTICE MAKES PROGRESS</span>
          <div class="cassette-reels"><i></i><span></span><i></i></div>
          <strong>好音乐，一起慢慢练。</strong>
        </div>
        <div class="cassette-bottom"></div>
      </div>
      <span class="story-footnote"><i class="status-dot"></i> SAME BAND, SAME BEAT.</span>
    </section>
    <section class="login-card">
      <div class="little-icon"><AppIcon name="music" :size="25" /></div>
      <p class="eyebrow">WELCOME BACK</p>
      <h2>回到我们的排练室</h2>
      <p class="muted">登录你的账号，记下今天的练习。</p>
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
      <div v-if="isLocal" class="demo-accounts">
        <div class="demo-title">
          <span class="status-dot"></span><strong>本地体验</strong><span>选择一位示例成员</span>
        </div>
        <div class="demo-members">
          <button
            v-for="(name, index) in accounts"
            :key="name"
            type="button"
            :aria-label="`使用${name}的体验账号`"
            :disabled="busy"
            @click="choose(index)"
          >
            {{ name }}
          </button>
        </div>
        <p>数据保存在当前电脑，重启后记录仍会保留。</p>
      </div>
      <p class="login-footnote">五个人的默契，从每一次练习开始。</p>
    </section>
  </main>
</template>
