<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AttendanceStatus, RecordInput, Rehearsal } from '../../shared/contracts';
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

const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'short', timeZone: 'Asia/Shanghai' });
const statusText = { present: '已出勤', leave: '已请假', absent: '缺席', upcoming: '待开始' };
const statusIcon = { present: 'check', leave: 'minus', absent: 'close', upcoming: '' };
const records = ref<Rehearsal[]>([]);
const loading = ref(true);
const error = ref('');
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
  () => records.value.filter((record) => record.date.startsWith(today.value.slice(0, 7))).length,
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
async function load() {
  try {
    records.value = await api<Rehearsal[]>('rehearsals.list');
    error.value = '';
  } catch (reason) {
    error.value = messageOf(reason);
  } finally {
    loading.value = false;
  }
}
useRefresh(load);
function open(record: Rehearsal) {
  selectedId.value = record.id;
  detailError.value = '';
}
function edit(record?: Rehearsal) {
  editing.value = record;
  selectedId.value = '';
  editor.value = true;
}
async function save(input: RecordInput & { create: boolean }) {
  const saved = await api<Rehearsal>('rehearsals.save', input);
  records.value = [saved, ...records.value.filter((record) => record.id !== saved.id)].sort(
    (a, b) => b.date.localeCompare(a.date),
  );
  if (bootstrap.value)
    for (const song of saved.songs)
      if (!bootstrap.value.songs.some((item) => item.id === song.id))
        bootstrap.value.songs.push(song);
  notify(input.create ? '排练已记录，记得为自己签到。' : '排练记录已更新。');
}
async function setStatus(status: AttendanceStatus) {
  if (!selected.value) return;
  busy.value = true;
  detailError.value = '';
  try {
    const saved = await api<Rehearsal>('attendance.set', {
      rehearsalId: selected.value.id,
      status,
    });
    records.value = records.value.map((record) => (record.id === saved.id ? saved : record));
    notify(status === 'present' ? '出勤已记录，统计已更新。' : '请假已记录，统计已更新。');
  } catch (reason) {
    detailError.value = messageOf(reason);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section>
    <BandBanner />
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
            <span class="status-badge" :class="statusClass(record)"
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
          :disabled="busy || statusOf(selected) === 'present'"
          @click="setStatus('present')"
        >
          <AppIcon name="check" :size="18" />{{
            statusOf(selected) === 'present' ? '我已签到' : '我参加了'
          }}</button
        ><button
          class="button soft"
          :disabled="busy || statusOf(selected) === 'leave'"
          @click="setStatus('leave')"
        >
          <AppIcon name="leaf" :size="17" />{{
            statusOf(selected) === 'leave' ? '我已请假' : '登记请假'
          }}
        </button>
      </div>
      <p class="form-note">可以补记或修改自己的状态，统计随之更新。</p>
      <button
        v-if="selected.createdBy === currentMember?.id"
        class="edit-record-link"
        :disabled="busy"
        @click="edit(selected)"
      >
        <AppIcon name="edit" :size="16" />修改排练记录
      </button>
    </Modal>
  </section>
</template>
