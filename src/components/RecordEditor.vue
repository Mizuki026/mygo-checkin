<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Practice, Rehearsal, RecordInput, RehearsalInput } from '../../shared/contracts';
import {
  normalizePracticeContent,
  practiceContentLength,
  PRACTICE_CONTENT_LIMIT,
  PRACTICE_CONTENT_TOO_LONG,
  RECORD_CONTENT_REQUIRED,
} from '../../shared/practice-content';
import { songs as catalog, today } from '../lib/state';
import { messageOf } from '../lib/api';
import Modal from './Modal.vue';
import AppIcon from './AppIcon.vue';
import { shanghaiDateTimeInput } from '../lib/rehearsal-time';

const props = defineProps<{
  kind: 'rehearsal' | 'practice';
  existing?: Rehearsal | Practice;
  save: (input: RecordInput & { create: boolean }) => Promise<void>;
}>();
const emit = defineEmits<{ close: [] }>();
const date = ref(props.existing?.date ?? today.value);
const rehearsal =
  props.kind === 'rehearsal' ? (props.existing as Rehearsal | undefined) : undefined;
const startTime = ref(
  rehearsal?.startsAt ? shanghaiDateTimeInput(rehearsal.startsAt).slice(11) : '',
);
const endTime = ref(rehearsal?.endsAt ? shanghaiDateTimeInput(rehearsal.endsAt) : '');
const timeRequired = computed(
  () => !props.existing || Boolean(rehearsal?.startsAt || startTime.value || endTime.value),
);
const selected = ref(props.existing?.songs.map((song) => song.title) ?? []);
const entry = ref('');
const practiceContent = ref(props.existing?.practiceContent ?? '');
const contentLength = computed(() =>
  practiceContentLength(normalizePracticeContent(practiceContent.value)),
);
const busy = ref(false);
const error = ref('');
const id = props.existing?.id ?? crypto.randomUUID();
const title = `${props.existing ? '修改' : '记录'}${props.kind === 'rehearsal' ? '集体排练' : '个人练习'}`;
const suggestions = computed(() =>
  catalog.value
    .filter(
      (song) =>
        !selected.value.includes(song.title) &&
        song.title.toLowerCase().includes(entry.value.trim().toLowerCase()),
    )
    .slice(0, 8),
);
function add(title = entry.value) {
  const value = title.trim();
  if (!value) return;
  if (value.length > 100) {
    error.value = '歌名不能超过100个字。';
    return false;
  }
  if (!selected.value.includes(value)) selected.value.push(value);
  entry.value = '';
  error.value = '';
}
async function submit() {
  if (add() === false) return;
  if (!date.value) {
    error.value = '请填写日期。';
    return;
  }
  const content = normalizePracticeContent(practiceContent.value);
  if (!selected.value.length && !content) {
    error.value = RECORD_CONTENT_REQUIRED;
    return;
  }
  if (contentLength.value > PRACTICE_CONTENT_LIMIT) {
    error.value = PRACTICE_CONTENT_TOO_LONG;
    return;
  }
  if (selected.value.length > 30) {
    error.value = '一次最多记录30首歌。';
    return;
  }
  const input: RehearsalInput & { create: boolean } = {
    id,
    date: date.value,
    songs: selected.value,
    practiceContent: content,
    create: !props.existing,
  };
  if (props.kind === 'rehearsal' && timeRequired.value) {
    if (!startTime.value || !endTime.value) {
      error.value = '请同时填写开始和结束时间。';
      return;
    }
    input.startsAt = `${date.value}T${startTime.value}:00+08:00`;
    input.endsAt = `${endTime.value}:00+08:00`;
    if (Date.parse(input.endsAt) <= Date.parse(input.startsAt)) {
      error.value = '结束时间须晚于开始时间，跨日排练请调整结束日期。';
      return;
    }
  }
  busy.value = true;
  error.value = '';
  try {
    await props.save(input);
    emit('close');
  } catch (reason) {
    error.value = messageOf(reason);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal :title="title" eyebrow="MAKE SOME MUSIC" :busy="busy" @close="emit('close')">
    <form class="record-form" @submit.prevent="submit">
      <label class="field"
        >{{ kind === 'rehearsal' ? '排练日期' : '练习日期'
        }}<input v-model="date" type="date" required :disabled="busy"
      /></label>
      <template v-if="kind === 'rehearsal'">
        <label class="field"
          >开始时间<input
            v-model="startTime"
            type="time"
            step="60"
            :required="timeRequired"
            :disabled="busy"
        /></label>
        <label class="field"
          >结束时间<input
            v-model="endTime"
            type="datetime-local"
            step="60"
            :required="timeRequired"
            :disabled="busy"
        /></label>
        <p class="form-note">
          时间按北京时间填写，结束可跨日。{{
            existing && !rehearsal?.startsAt
              ? '历史记录可暂不补时间，补齐后才计入时长。'
              : '到结束时间后自动计入排练时长。'
          }}
        </p>
      </template>
      <div class="field">
        <label for="song-entry">{{
          kind === 'rehearsal' ? '这次一起练了哪些歌' : '这次练了哪些歌'
        }}</label>
        <div class="song-entry">
          <input
            id="song-entry"
            v-model="entry"
            autocomplete="off"
            placeholder="输入歌名，点击添加"
            maxlength="100"
            :disabled="busy"
            @keydown.enter.prevent="add()"
          /><button
            type="button"
            class="button soft"
            :disabled="busy || !entry.trim()"
            @click="add()"
          >
            添加
          </button>
        </div>
      </div>
      <div v-if="selected.length" class="selected-songs">
        <span v-for="(song, index) in selected" :key="song" class="song-chip selected"
          >{{ song
          }}<button
            type="button"
            :aria-label="`移除${song}`"
            :disabled="busy"
            @click="selected.splice(index, 1)"
          >
            <AppIcon name="close" :size="14" /></button
        ></span>
      </div>
      <div v-if="suggestions.length" class="song-suggestions">
        <span class="muted small">已有歌曲 · 点击添加</span>
        <div class="chips">
          <button
            v-for="song in suggestions"
            :key="song.id"
            type="button"
            class="suggestion"
            :disabled="busy"
            @click="add(song.title)"
          >
            <AppIcon name="plus" :size="13" />{{ song.title }}
          </button>
        </div>
      </div>
      <div class="field">
        <label for="practice-content">练习内容</label>
        <textarea
          id="practice-content"
          v-model="practiceContent"
          rows="4"
          :placeholder="kind === 'rehearsal' ? '例如：节奏配合、即兴' : '例如：音阶、基本功'"
          :disabled="busy"
          aria-describedby="content-hint content-count"
        />
        <span id="content-count" class="muted small"
          >{{ contentLength }} / {{ PRACTICE_CONTENT_LIMIT }}字</span
        >
      </div>
      <p id="content-hint" class="form-note">歌曲和练习内容至少填写一项，也可以同时填写。</p>
      <p class="form-note">
        {{
          kind === 'rehearsal'
            ? '排练创建后，每位成员自行签到或登记请假。'
            : '同一天可以记录多次，练习天数会自动去重。'
        }}
      </p>
      <p v-if="error" role="alert" class="error-message">{{ error }}</p>
      <div class="modal-actions">
        <button class="button subtle" type="button" :disabled="busy" @click="emit('close')">
          取消</button
        ><button class="button primary" type="submit" :disabled="busy">
          <AppIcon name="check" :size="18" />{{ busy ? '正在保存…' : '保存记录' }}
        </button>
      </div>
    </form>
  </Modal>
</template>
