<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Practice, RecordInput } from '../../shared/contracts';
import { api, messageOf } from '../lib/api';
import {
  bootstrap,
  currentMember,
  dateLabel,
  members,
  nameOf,
  notify,
  today,
  useRefresh,
} from '../lib/state';
import AppIcon from '../components/AppIcon.vue';
import RecordEditor from '../components/RecordEditor.vue';

const records = ref<Practice[]>([]);
const loading = ref(true);
const error = ref('');
const memberFilter = ref('all');
const editor = ref(false);
const editing = ref<Practice>();
const visible = computed(() =>
  records.value.filter(
    (record) => memberFilter.value === 'all' || record.memberId === memberFilter.value,
  ),
);
const ownMonth = computed(() =>
  records.value.filter(
    (record) =>
      record.memberId === currentMember.value?.id &&
      record.date.startsWith(today.value.slice(0, 7)),
  ),
);
const days = computed(() => new Set(ownMonth.value.map((record) => record.date)).size);
const songCount = computed(
  () => new Set(ownMonth.value.flatMap((record) => record.songs.map((song) => song.id))).size,
);
async function load() {
  try {
    records.value = await api<Practice[]>('practices.list');
    error.value = '';
  } catch (reason) {
    error.value = messageOf(reason);
  } finally {
    loading.value = false;
  }
}
useRefresh(load);
function edit(record?: Practice) {
  editing.value = record;
  editor.value = true;
}
async function save(input: RecordInput & { create: boolean }) {
  const saved = await api<Practice>('practices.save', input);
  records.value = [saved, ...records.value.filter((record) => record.id !== saved.id)].sort(
    (a, b) => b.date.localeCompare(a.date),
  );
  if (bootstrap.value)
    for (const song of saved.songs)
      if (!bootstrap.value.songs.some((item) => item.id === song.id))
        bootstrap.value.songs.push(song);
  notify(input.create ? '又多一份积累，练习已记录。' : '练习记录已更新。');
}
</script>
<template>
  <section>
    <div class="page-heading">
      <div>
        <p class="eyebrow">YOUR DAILY PRACTICE</p>
        <h1>个人练习<span class="heading-dot">.</span></h1>
        <p class="muted">一个人的积累，会在合奏时被听见。</p>
      </div>
      <button class="button primary" @click="edit()">
        <AppIcon name="plus" :size="18" />记录练习
      </button>
    </div>
    <div class="practice-overview">
      <div class="practice-note">
        <span class="little-icon"><AppIcon name="music" :size="24" /></span>
        <div>
          <p class="eyebrow">ONE DAY AT A TIME</p>
          <h2>今天，也离好声音近了一点。</h2>
          <p class="muted small">你的本月练习，在这里慢慢累积。</p>
        </div>
      </div>
      <div class="practice-metrics">
        <div>
          <strong>{{ days }}</strong><span>练习天数</span>
        </div>
        <div>
          <strong>{{ ownMonth.length }}</strong><span>练习次数</span>
        </div>
        <div>
          <strong>{{ songCount }}</strong><span>练过的歌</span>
        </div>
      </div>
    </div>
    <div class="section-toolbar">
      <div class="section-title">
        <h2>练习日记</h2>
        <span>{{ visible.length }}条</span>
      </div>
      <label class="inline-select"
        ><span class="sr-only">查看哪位成员的练习</span
        ><select v-model="memberFilter">
          <option value="all">全部成员</option>
          <option v-for="member in members" :key="member.id" :value="member.id">
            {{ member.displayName }}{{ member.id === currentMember?.id ? '（我）' : '' }}
          </option>
        </select></label
      >
    </div>
    <div v-if="error" class="error-banner" role="alert">
      {{ error }}<button class="text-button" @click="load">重试</button>
    </div>
    <div v-if="loading" class="loading-panel">正在翻开练习日记…</div>
    <div v-else-if="!visible.length && !error" class="empty-state">
      <span class="empty-icon"><AppIcon name="music" :size="32" /></span>
      <h3>每一次练习，都算数。</h3>
      <p>记下今天练过的歌，积累自己的音乐日常。</p>
      <button class="button soft" @click="edit()">记录一次练习</button>
    </div>
    <div v-else class="practice-grid">
      <article v-for="record in visible" :key="record.id" class="practice-card">
        <div class="practice-card-top">
          <span
            class="avatar"
            :class="`tone-${Math.max(
              0,
              members.findIndex((member) => member.id === record.memberId),
            )}`"
            >{{ nameOf(record.memberId).slice(0, 1) }}</span
          >
          <div>
            <strong
              >{{ nameOf(record.memberId)
              }}<span v-if="record.memberId === currentMember?.id" class="me-label"
                >我</span
              ></strong
            ><span class="practice-card-date"
              >{{ dateLabel(record.date) }} · {{ record.date.slice(0, 4) }}</span
            >
          </div>
          <button
            v-if="record.memberId === currentMember?.id"
            class="icon-button"
            :aria-label="`修改${record.date}的个人练习`"
            @click="edit(record)"
          >
            <AppIcon name="edit" :size="17" />
          </button>
        </div>
        <div class="practice-song-label">
          <span>本次练习</span><span>{{ record.songs.length }}首歌</span>
        </div>
        <div class="chips">
          <span v-for="song in record.songs" :key="song.id" class="song-chip"
            ><AppIcon name="music" :size="12" />{{ song.title }}</span
          >
        </div>
        <div class="practice-card-bottom">
          <span v-if="record.date === today"><i class="status-dot"></i>今天的积累</span
          ><span v-else>留下一拍，再向前一步。</span
          ><span class="tiny-wave" aria-hidden="true">▂ ▄ ▆ ▃ ▅</span>
        </div>
      </article>
    </div>
    <RecordEditor
      v-if="editor"
      kind="practice"
      :existing="editing"
      :save="save"
      @close="editor = false"
    />
  </section>
</template>
