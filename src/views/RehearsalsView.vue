<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type {
  AttendanceStatus,
  MonthlyRehearsalDuration,
  RehearsalInput,
  Rehearsal,
} from '../../shared/contracts';
import { shanghaiToday } from '../../shared/contracts';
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
import BandBanner from '../components/BandBanner.vue';
import MemberAvatar from '../components/MemberAvatar.vue';
import AppIcon from '../components/AppIcon.vue';
import Modal from '../components/Modal.vue';
import RecordEditor from '../components/RecordEditor.vue';
import { formatDuration, rehearsalTimeLabel } from '../lib/rehearsal-time';

const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'Asia/Shanghai' });
const statusText = { present: '已出勤', leave: '已请假', absent: '缺席', upcoming: '待开始' };
const statusIcon = { present: 'check', leave: 'minus', absent: 'close', upcoming: '' };
const records = ref<Rehearsal[]>([]);
const loading = ref(true);
const error = ref('');
const duration = ref<MonthlyRehearsalDuration>();
const durationError = ref('');
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let refreshing: Promise<void> | undefined;
let refreshAgain = false;
let revision = 0;
let active = true;
let requestAge = 0;
const filter = ref('all');
const selectedId = ref('');
const editor = ref(false);
const editing = ref<Rehearsal>();
const selected = computed(() => records.value.find((record) => record.id === selectedId.value));
const busy = ref(false);
const detailError = ref('');
const visible = computed(() =>
  records.value.filter(
    (record) =>
      filter.value === 'all' ||
      (filter.value === 'upcoming' ? record.date > today.value : record.date <= today.value),
  ),
);
const monthCount = computed(
  () =>
    records.value.filter(
      (record) => !record.cancelled && record.date.startsWith(today.value.slice(0, 7)),
    ).length,
);
function statusOf(record: Rehearsal, memberId = currentMember.value?.id) {
  return record.attendance.find((attendance) => attendance.memberId === memberId)?.status;
}
function statusClass(record: Rehearsal, memberId = currentMember.value?.id) {
  return statusOf(record, memberId) || (record.date > today.value ? 'upcoming' : 'absent');
}
function statusLabel(record: Rehearsal, memberId = currentMember.value?.id) {
  return statusText[statusClass(record, memberId)];
}
function scheduleRefresh() {
  clearTimeout(refreshTimer);
  if (!active || document.visibilityState !== 'visible') return;
  const due =
    duration.value && !durationError.value
      ? Date.parse(duration.value.nextRefreshAt) - Date.parse(duration.value.serverNow) - requestAge
      : 60000;
  refreshTimer = setTimeout(() => void load(), Math.min(60000, Math.max(250, due)));
}
function load(): Promise<void> {
  refreshAgain = true;
  if (refreshing) return refreshing;
  clearTimeout(refreshTimer);
  refreshing = (async () => {
    do {
      refreshAgain = false;
      const requestedRevision = revision;
      const started = performance.now();
      const [list, summary] = await Promise.allSettled([
        api<Rehearsal[]>('rehearsals.list'),
        api<MonthlyRehearsalDuration>('rehearsals.monthly-duration'),
      ]);
      if (!active) return;
      if (requestedRevision !== revision) {
        refreshAgain = true;
        continue;
      }
      if (list.status === 'fulfilled') {
        records.value = list.value;
        error.value = '';
      } else error.value = messageOf(list.reason);
      if (summary.status === 'fulfilled') {
        duration.value = summary.value;
        durationError.value = '';
        requestAge = performance.now() - started;
        if (bootstrap.value)
          bootstrap.value.today = shanghaiToday(new Date(summary.value.serverNow));
      } else durationError.value = messageOf(summary.reason);
      loading.value = false;
    } while (refreshAgain && active);
  })().finally(() => {
    refreshing = undefined;
    scheduleRefresh();
  });
  return refreshing;
}
useRefresh(load);
function visibilityChanged() {
  if (document.visibilityState !== 'visible') clearTimeout(refreshTimer);
}
onMounted(() => document.addEventListener('visibilitychange', visibilityChanged));
onUnmounted(() => {
  active = false;
  clearTimeout(refreshTimer);
  document.removeEventListener('visibilitychange', visibilityChanged);
});
function open(record: Rehearsal) {
  selectedId.value = record.id;
  detailError.value = '';
}
function edit(record?: Rehearsal) {
  editing.value = record;
  selectedId.value = '';
  editor.value = true;
}
async function save(input: RehearsalInput & { create: boolean }) {
  const saved = await api<Rehearsal>('rehearsals.save', input);
  revision++;
  records.value = [saved, ...records.value.filter((record) => record.id !== saved.id)].sort(
    (a, b) => b.date.localeCompare(a.date),
  );
  if (bootstrap.value)
    for (const song of saved.songs)
      if (!bootstrap.value.songs.some((item) => item.id === song.id))
        bootstrap.value.songs.push(song);
  notify(input.create ? '排练已记录，记得为自己签到。' : '排练记录已更新。');
  await load();
}
async function setStatus(status: AttendanceStatus) {
  if (!selected.value || selected.value.cancelled) return;
  busy.value = true;
  detailError.value = '';
  try {
    const saved = await api<Rehearsal>('attendance.set', {
      rehearsalId: selected.value.id,
      status,
    });
    revision++;
    records.value = records.value.map((record) => (record.id === saved.id ? saved : record));
    notify(status === 'present' ? '出勤已记录，统计已更新。' : '请假已记录，统计已更新。');
    await load();
  } catch (reason) {
    detailError.value = messageOf(reason);
    await load();
  } finally {
    busy.value = false;
  }
}
async function setCancelled() {
  if (!selected.value) return;
  busy.value = true;
  detailError.value = '';
  try {
    const saved = await api<Rehearsal>('rehearsals.set-cancelled', {
      rehearsalId: selected.value.id,
      cancelled: !selected.value.cancelled,
    });
    revision++;
    records.value = records.value.map((record) => (record.id === saved.id ? saved : record));
    notify(saved.cancelled ? '排练已取消，已从统计中移除。' : '排练已恢复，原出勤记录已保留。');
    await load();
  } catch (reason) {
    detailError.value = messageOf(reason);
    await load();
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section>
    <BandBanner />
    <section class="rehearsal-duration" aria-label="本月排练时长">
      <div class="duration-heading">
        <AppIcon name="clock" :size="20" />
        <h2>{{ durationError && duration ? '排练时长（上次结果）' : '本月排练时长' }}</h2>
        <span v-if="duration">{{ duration.month }}</span>
      </div>
      <strong v-if="duration" class="duration-total">{{
        formatDuration(duration.totalMinutes)
      }}</strong>
      <p v-else-if="!durationError" class="muted">正在统计排练时长…</p>
      <p v-if="durationError" class="error-message" role="alert">
        {{ duration ? '更新失败，当前显示上次结果。' : '' }}{{ durationError }}
        <button class="text-button" @click="load">重试</button>
      </p>
      <p class="muted small">仅累计已结束且未取消的排练，按开始月份统计</p>
    </section>
    <div class="page-heading">
      <div class="section-title">
        <h1>集体排练</h1>
        <span>本月 {{ monthCount }} 次</span>
      </div>
      <button class="button primary" @click="edit()">
        <AppIcon name="plus" :size="18" />记录排练
      </button>
    </div>
    <div class="section-toolbar">
      <div class="segmented" aria-label="排练筛选">
        <button :aria-pressed="filter === 'all'" @click="filter = 'all'">全部排练</button
        ><button :aria-pressed="filter === 'past'" @click="filter = 'past'">已发生</button
        ><button :aria-pressed="filter === 'upcoming'" @click="filter = 'upcoming'">待开始</button>
      </div>
      <button class="icon-button" aria-label="刷新排练" @click="load">
        <AppIcon name="refresh" :size="18" />
      </button>
    </div>
    <div v-if="error" class="error-banner" role="alert">
      {{ error }}<button class="text-button" @click="load">重试</button>
    </div>
    <div v-if="loading" class="loading-panel">正在翻开排练记录…</div>
    <div v-else-if="!visible.length && !error" class="empty-state">
      <span class="empty-icon"><AppIcon name="calendar" :size="32" /></span>
      <h3>这一页，等你们来写。</h3>
      <p>记录一次排练，留下练过的歌、练习内容和一起的人。</p>
      <button class="button soft" @click="edit()">
        <AppIcon name="plus" :size="16" />记录排练
      </button>
    </div>
    <div v-else class="rehearsal-list">
      <article v-for="record in visible" :key="record.id" class="session-card">
        <button
          class="session-card-button"
          :aria-label="`查看${record.date}的排练`"
          :aria-description="
            members
              .map((member) => member.displayName + ' ' + statusLabel(record, member.id))
              .join('，')
          "
          @click="open(record)"
        >
          <time class="date-tile" :datetime="record.date">
            <strong>{{ record.date.slice(5, 10).replace('-', '.') }}</strong>
            <span>{{ record.date.slice(0, 4) }} · {{ weekday.format(new Date(record.date)) }}</span>
          </time>
          <div class="session-body">
            <div v-if="record.songs.length || record.date === today" class="chips">
              <span v-if="record.date === today" class="today-tag">今天</span>
              <span v-for="song in record.songs" :key="song.id" class="song-chip">
                <AppIcon name="music" :size="14" />{{ song.title }}
              </span>
            </div>
            <p v-if="record.practiceContent" class="practice-content-text content-preview">
              {{ record.practiceContent }}
            </p>
            <div class="session-meta">
              <AppIcon name="members" :size="15" />
              <span
                >{{
                  record.attendance.filter((item) => item.status === 'present').length
                }}
                人出勤</span
              >
              <span
                >{{
                  record.attendance.filter((item) => item.status === 'leave').length
                }}
                人请假</span
              >
              <span class="creator">{{ nameOf(record.createdBy) }} 创建</span>
            </div>
            <p class="session-time">{{ rehearsalTimeLabel(record.startsAt, record.endsAt) }}</p>
          </div>
          <div class="roll-call">
            <span
              v-for="member in members"
              :key="member.id"
              class="attendee"
              :title="member.displayName + ' · ' + statusLabel(record, member.id)"
            >
              <MemberAvatar :name="member.displayName" />
              <i
                v-if="statusClass(record, member.id) !== 'upcoming'"
                :class="statusClass(record, member.id)"
              >
                <AppIcon :name="statusIcon[statusClass(record, member.id)]" :size="10" />
              </i>
            </span>
          </div>
          <div class="session-end">
            <span v-if="record.cancelled" class="status-badge cancelled">已取消</span>
            <span class="status-badge" :class="statusClass(record)" v-else
              ><i></i>{{ statusLabel(record) }}</span
            >
            <AppIcon name="arrow" :size="18" />
          </div>
        </button>
      </article>
    </div>
    <p v-if="records.length" class="list-footnote">
      共 {{ visible.length }} 条记录 · 缺席状态会在本人补打后自动更新
    </p>
    <RecordEditor
      v-if="editor"
      kind="rehearsal"
      :existing="editing"
      :save="save"
      @close="editor = false"
    />
    <Modal
      v-if="selected"
      :title="dateLabel(selected.date)"
      eyebrow="REHEARSAL DETAILS"
      :busy="busy"
      @close="selectedId = ''"
    >
      <div class="detail-info">
        <span>{{ selected.date }}</span><span>{{ nameOf(selected.createdBy) }}创建</span>
      </div>
      <p class="detail-time">
        {{ rehearsalTimeLabel(selected.startsAt, selected.endsAt)
        }}<span class="small muted"> · 北京时间</span>
      </p>
      <p v-if="selected.cancelled" class="cancelled-note">
        排练已取消，暂不能登记出勤或请假。原出勤记录已保留。
      </p>
      <div v-if="selected.songs.length" class="detail-song-list">
        <h3>
          本次歌单 <span class="muted small">{{ selected.songs.length }}首</span>
        </h3>
        <div class="chips">
          <span v-for="song in selected.songs" :key="song.id" class="song-chip"
            ><AppIcon name="music" :size="14" />{{ song.title }}</span
          >
        </div>
      </div>
      <p v-else class="muted small">本次未记录歌曲</p>
      <div v-if="selected.practiceContent" class="detail-practice-content">
        <h3>练习内容</h3>
        <p class="practice-content-text">{{ selected.practiceContent }}</p>
      </div>
      <div class="attendance-heading">
        <h3>谁在现场</h3>
        <span class="small muted">每位成员自行登记</span>
      </div>
      <div class="attendance-list">
        <div v-for="member in members" :key="member.id" class="attendance-row">
          <MemberAvatar :name="member.displayName" /><strong
            >{{ member.displayName
            }}<span v-if="member.id === currentMember?.id" class="me-label">我</span></strong
          ><span class="status-badge" :class="statusClass(selected, member.id)"
            ><i></i>{{ statusLabel(selected, member.id) }}</span
          >
        </div>
      </div>
      <p v-if="detailError" class="error-message" role="alert">{{ detailError }}</p>
      <div class="attendance-actions">
        <button
          class="button primary"
          :disabled="busy || selected.cancelled || statusOf(selected) === 'present'"
          @click="setStatus('present')"
        >
          <AppIcon name="check" :size="18" />{{
            statusOf(selected) === 'present' ? '我已签到' : '我参加了'
          }}</button
        ><button
          class="button soft"
          :disabled="busy || selected.cancelled || statusOf(selected) === 'leave'"
          @click="setStatus('leave')"
        >
          <AppIcon name="leaf" :size="17" />{{
            statusOf(selected) === 'leave' ? '我已请假' : '登记请假'
          }}
        </button>
      </div>
      <p v-if="!selected.cancelled" class="form-note">可以补记或修改自己的状态，统计随之更新。</p>
      <button
        v-if="selected.createdBy === currentMember?.id"
        class="edit-record-link"
        :disabled="busy"
        @click="edit(selected)"
      >
        <AppIcon name="edit" :size="16" />修改排练记录
      </button>
      <button
        v-if="selected.createdBy === currentMember?.id"
        class="edit-record-link"
        :disabled="busy"
        @click="setCancelled"
      >
        <AppIcon :name="selected.cancelled ? 'refresh' : 'close'" :size="16" />{{
          selected.cancelled ? '恢复排练' : '取消排练'
        }}
      </button>
    </Modal>
  </section>
</template>
