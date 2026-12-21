<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Statistics } from '../../shared/contracts';
import { monthRange } from '../../shared/contracts';
import { api, messageOf } from '../lib/api';
import { currentMember, members, nameOf, today, useRefresh } from '../lib/state';
import AppIcon from '../components/AppIcon.vue';

const month = ref(today.value.slice(0, 7));
const range = ref(monthRange(today.value));
const draftFrom = ref(range.value.from);
const draftTo = ref(range.value.to);
const custom = ref(false);
const data = ref<Statistics>();
const loading = ref(true);
const error = ref('');
const selectedMember = ref(currentMember.value!.id);
let sequence = 0;
const selectedSongs = computed(
  () => data.value?.members.find((member) => member.memberId === selectedMember.value)?.songs ?? [],
);
const totalPractice = computed(
  () => data.value?.members.reduce((sum, member) => sum + member.practiceCount, 0) ?? 0,
);
const songMax = computed(() => Math.max(1, ...selectedSongs.value.map((song) => song.count)));
async function load() {
  const request = ++sequence;
  if (data.value && (data.value.from !== range.value.from || data.value.to !== range.value.to)) {
    data.value = undefined;
  }
  loading.value = true;
  error.value = '';
  try {
    const result = await api<Statistics>('statistics', range.value);
    if (request === sequence) data.value = result;
  } catch (reason) {
    if (request === sequence) error.value = messageOf(reason);
  } finally {
    if (request === sequence) loading.value = false;
  }
}
useRefresh(load);
function selectMonth() {
  if (!/^\d{4}-\d{2}$/.test(month.value)) return;
  range.value = monthRange(`${month.value}-01`);
  draftFrom.value = range.value.from;
  draftTo.value = range.value.to;
  custom.value = false;
  void load();
}
function applyRange() {
  if (!draftFrom.value || !draftTo.value || draftFrom.value > draftTo.value) {
    error.value = '开始日期不能晚于结束日期。';
    return;
  }
  range.value = { from: draftFrom.value, to: draftTo.value };
  void load();
}
</script>
<template>
  <section>
    <div class="page-heading">
      <div>
        <p class="eyebrow">SMALL STEPS, REAL PROGRESS</p>
        <h1>练习统计<span class="heading-dot">.</span></h1>
        <p class="muted">看看我们一起走了多远。</p>
      </div>
      <button class="icon-button bordered" aria-label="刷新统计" :disabled="loading" @click="load">
        <AppIcon name="refresh" />
      </button>
    </div>
    <div class="period-panel">
      <div class="period-title">
        <AppIcon name="calendar" :size="20" /><strong>统计时间</strong>
      </div>
      <label class="month-input"
        ><span class="sr-only">统计月份</span
        ><input v-model="month" type="month" @change="selectMonth" /></label
      ><button
        class="button subtle small-button"
        :class="{ chosen: custom }"
        @click="custom = !custom"
      >
        自选日期</button
      ><span class="period-caption">{{ range.from }} — {{ range.to }}</span>
    </div>
    <form v-if="custom" class="custom-range" @submit.prevent="applyRange">
      <label class="field">开始日期<input v-model="draftFrom" type="date" required /></label
      ><span class="muted">至</span
      ><label class="field">结束日期<input v-model="draftTo" type="date" required /></label
      ><button class="button primary" type="submit" :disabled="loading">查看统计</button>
    </form>
    <div v-if="error" class="error-banner" role="alert">
      {{ error }}<button class="text-button" @click="load">重试</button>
    </div>
    <div v-if="loading && !data" class="loading-panel">正在整理我们的积累…</div>
    <div v-if="data" :aria-busy="loading">
      <div class="stats-summary">
        <div class="summary-card">
          <span class="summary-icon"><AppIcon name="calendar" :size="24" /></span>
          <div>
            <p>集体排练</p>
            <strong>{{ data.rehearsalCount }}<small>次</small></strong>
          </div>
          <span class="summary-caption">未来排练不计入</span>
        </div>
        <div class="summary-card">
          <span class="summary-icon peach"><AppIcon name="music" :size="24" /></span>
          <div>
            <p>全员个人练习</p>
            <strong>{{ totalPractice }}<small>次</small></strong>
          </div>
          <span class="summary-caption">与集体排练分开统计</span>
        </div>
      </div>
      <section class="data-panel">
        <div class="panel-heading">
          <div>
            <p class="eyebrow">SHOWING UP TOGETHER</p>
            <h2>集体排练出勤</h2>
          </div>
          <span class="muted small">共{{ members.length }}位成员</span>
        </div>
        <div class="table-wrap">
          <table class="stats-table">
            <thead>
              <tr>
                <th scope="col">成员</th>
                <th scope="col"><i class="legend-dot green"></i>出勤</th>
                <th scope="col"><i class="legend-dot amber"></i>请假</th>
                <th scope="col"><i class="legend-dot gray"></i>缺席</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in data.members" :key="row.memberId">
                <th scope="row">
                  <span class="table-member"
                    ><span class="avatar small-avatar" :class="`tone-${index}`">{{
                      nameOf(row.memberId).slice(0, 1)
                    }}</span
                    >{{ nameOf(row.memberId)
                    }}<span v-if="row.memberId === currentMember?.id" class="me-label"
                      >我</span
                    ></span
                  >
                </th>
                <td class="number present-number">{{ row.present }}</td>
                <td class="number leave-number">{{ row.leave }}</td>
                <td class="number muted">{{ row.absent }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="panel-note">未打卡且未请假暂算缺席，本人补记后自动更新。</p>
      </section>
      <section class="data-panel">
        <div class="panel-heading">
          <div>
            <p class="eyebrow">EVERY LITTLE PRACTICE COUNTS</p>
            <h2>个人练习积累</h2>
          </div>
          <AppIcon name="wave" :size="25" />
        </div>
        <div class="table-wrap">
          <table class="stats-table">
            <thead>
              <tr>
                <th scope="col">成员</th>
                <th scope="col">练习天数</th>
                <th scope="col">练习次数</th>
                <th scope="col">练过的歌</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in data.members" :key="row.memberId">
                <th scope="row">
                  <span class="table-member"
                    ><span class="avatar small-avatar" :class="`tone-${index}`">{{
                      nameOf(row.memberId).slice(0, 1)
                    }}</span
                    >{{ nameOf(row.memberId)
                    }}<span v-if="row.memberId === currentMember?.id" class="me-label"
                      >我</span
                    ></span
                  >
                </th>
                <td class="number">{{ row.practiceDays }}</td>
                <td class="number">{{ row.practiceCount }}</td>
                <td class="number muted">{{ row.songs.length }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="panel-note">同一天的多次练习算1天，每条记录单独算1次。</p>
      </section>
      <section class="data-panel song-stats-panel">
        <div class="panel-heading">
          <div>
            <p class="eyebrow">ON REPEAT</p>
            <h2>每首歌，练了几次</h2>
          </div>
          <label class="inline-select"
            ><span class="sr-only">查看哪位成员的歌曲统计</span
            ><select v-model="selectedMember">
              <option v-for="member in members" :key="member.id" :value="member.id">
                {{ member.displayName }}
              </option>
            </select></label
          >
        </div>
        <div v-if="!selectedSongs.length" class="compact-empty">
          这个时间段还没有个人练习歌曲记录。
        </div>
        <ol v-else class="song-ranking">
          <li v-for="(song, index) in selectedSongs" :key="song.songId">
            <span class="song-rank">{{ (index + 1).toString().padStart(2, '0') }}</span>
            <div class="song-progress">
              <div>
                <strong>{{ song.title }}</strong><span>{{ song.count }}次</span>
              </div>
              <div class="progress-track">
                <i :style="{ width: `${(song.count / songMax) * 100}%` }"></i>
              </div>
            </div>
            <AppIcon name="music" :size="17" />
          </li>
        </ol>
        <p class="panel-note">按个人练习记录计数；同一条记录中的同一首歌只算1次。</p>
      </section>
    </div>
  </section>
</template>
