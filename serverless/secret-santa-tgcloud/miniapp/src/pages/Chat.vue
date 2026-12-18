<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { call } from '../api/client.js';
import { state, toast } from '../composables/useSession.js';
import AppIcon from '../components/ui/AppIcon.vue';
import { useUnread } from '../composables/useUnread.js';
import { compressImage } from '../utils/image.js';
import { linkify } from '../utils/linkify.js';
import { openLink } from '../telegram/webapp.js';

const route = useRoute();
const campaignId = Number(route.params.id);
const { unread, refresh: refreshUnread } = useUnread(campaignId);
const messages = ref([]);
const roles = ref([]);
const role = ref(route.query.role === 'santa' ? 'santa' : 'recipient');
const chatBlocked = ref(false);
const campaignStatus = ref('');
const loading = ref(true);
const error = ref('');
const text = ref('');
const sending = ref(false);
const listRef = ref(null);
const photos = reactive({});
const photoLoading = reactive({});
const fileInput = ref(null);
const attachment = ref(null);
const photoBusy = ref(false);
const viewer = ref(null);
let timer = null;
let switched = false;

const title = computed(() => (role.value === 'santa' ? 'Чат с получателем' : 'Санта на связи'));
const placeholder = computed(() =>
  role.value === 'santa' ? 'Написать получателю…' : 'Написать Санте…',
);
const photoMax = computed(() => state.boot?.photoMaxBytes ?? 320 * 1024);
const readOnly = computed(() => chatBlocked.value || campaignStatus.value === 'completed');
const roleLabel = (value) => (value === 'recipient' ? 'Мой Санта' : 'Мой получатель');

function scrollBottom() {
  nextTick(() => {
    if (listRef.value) listRef.value.scrollTop = listRef.value.scrollHeight;
  });
}

async function loadPhoto(message) {
  if (!message?.hasPhoto || photos[message.id] || photoLoading[message.id]) return;
  photoLoading[message.id] = true;
  try {
    const result = await call('getChatPhoto', {
      campaignId,
      role: role.value,
      messageId: message.id,
    });
    if (result?.dataUrl) photos[message.id] = result.dataUrl;
  } catch {
    // фото может быть временно недоступно
  } finally {
    photoLoading[message.id] = false;
  }
}

function mergeMessages(incoming) {
  const map = new Map(messages.value.map((message) => [message.id, message]));
  for (const message of incoming) {
    map.set(message.id, message);
    if (message.hasPhoto) loadPhoto(message);
  }
  messages.value = [...map.values()].sort((a, b) => a.id - b.id);
}

async function load(silent = false) {
  if (!silent) loading.value = true;
  try {
    const lastSeen = messages.value.length ? messages.value[messages.value.length - 1].id : null;
    const result = await call('getThread', {
      campaignId,
      role: role.value,
      markRead: typeof document !== 'undefined' && document.visibilityState === 'visible',
      ...(lastSeen ? { upToId: lastSeen } : {}),
    });
    roles.value = result.roles ?? [];
    if (!roles.value.includes(role.value) && roles.value.length && !switched) {
      switched = true;
      role.value = roles.value[0];
      return load(silent);
    }
    mergeMessages(result.messages ?? []);
    chatBlocked.value = Boolean(result.chatBlocked);
    campaignStatus.value = result.campaignStatus;
    error.value = '';
    if (!silent) {
      scrollBottom();
      refreshUnread();
    }
  } catch (e) {
    if (!silent) error.value = e.message || 'Не удалось открыть чат.';
  } finally {
    if (!silent) loading.value = false;
  }
}

function switchRole(next) {
  if (next === role.value) return;
  role.value = next;
  messages.value = [];
  text.value = '';
  attachment.value = null;
  viewer.value = null;
  error.value = '';
  load();
}

function pickFile() {
  if (readOnly.value || photoBusy.value) return;
  fileInput.value?.click();
}

async function onFile(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (file.type && !file.type.startsWith('image/')) {
    toast('Можно прикрепить только изображение.');
    return;
  }
  photoBusy.value = true;
  try {
    const base64 = await compressImage(file, photoMax.value);
    attachment.value = {
      dataBase64: base64,
      dataUrl: `data:image/jpeg;base64,${base64}`,
    };
  } catch (e) {
    toast(e.message || 'Не удалось подготовить фото.');
  } finally {
    photoBusy.value = false;
  }
}

function clearAttachment() {
  attachment.value = null;
}

function openPhoto(message) {
  if (!photos[message.id]) return;
  viewer.value = photos[message.id];
}

function closeViewer() {
  viewer.value = null;
}

function onKey(event) {
  if (event.key === 'Escape' && viewer.value) closeViewer();
}

async function send() {
  const body = text.value.trim();
  const pending = attachment.value;
  if ((!body && !pending) || sending.value) return;
  sending.value = true;
  try {
    const id =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const result = await call('sendChatMessage', {
      campaignId,
      role: role.value,
      text: body,
      clientMsgId: id,
      ...(pending ? { dataBase64: pending.dataBase64, mime: 'image/jpeg' } : {}),
    });
    if (pending && result?.message?.id) photos[result.message.id] = pending.dataUrl;
    text.value = '';
    attachment.value = null;
    if (result?.message) {
      mergeMessages([result.message]);
      scrollBottom();
    }
  } catch (e) {
    toast(e.message);
  } finally {
    sending.value = false;
  }
}

async function report(message) {
  if (message.reported) {
    toast('Жалоба уже отправлена.');
    return;
  }
  if (!window.confirm('Пожаловаться на сообщение организатору?')) return;
  try {
    await call('reportMessage', {
      campaignId,
      role: role.value,
      messageId: message.id,
      reason: 'Жалоба из чата',
    });
    message.reported = true;
    toast('Жалоба отправлена. Организатор разберётся.');
  } catch (e) {
    toast(e.message);
  }
}

function time(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

watch(viewer, (value) => {
  if (typeof document !== 'undefined') document.body.style.overflow = value ? 'hidden' : '';
});

onMounted(async () => {
  document.addEventListener('keydown', onKey);
  await load();
  timer = setInterval(() => {
    if (document.visibilityState === 'visible') load(true);
  }, 6000);
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
  document.removeEventListener('keydown', onKey);
  document.body.style.overflow = '';
});
</script>

<template>
  <div class="page chat-page">
    <div>
      <p class="eyebrow">Анонимный чат</p>
      <h1 class="display" style="font-size: clamp(23px, 6vw, 28px)">{{ title }}</h1>
      <p class="small muted" style="margin-top: 6px">
        Не раскрывайте себя до завершения кампании. Организатор видит только жалобы.
      </p>
    </div>

    <div v-if="roles.length > 1" class="role-tabs" role="tablist" aria-label="Кому пишем">
      <button
        v-for="item in roles"
        :key="item"
        class="role-tabs__item"
        :class="{ 'role-tabs__item--active': item === role }"
        type="button"
        role="tab"
        :aria-selected="item === role"
        @click="switchRole(item)"
      >
        {{ roleLabel(item) }}
        <span v-if="unread[item] > 0" class="role-tabs__badge" aria-hidden="true">
          {{ unread[item] > 99 ? '99+' : unread[item] }}
        </span>
      </button>
    </div>

    <div v-if="loading" class="stack">
      <div class="skeleton" style="height: 64px; width: 75%" />
      <div class="skeleton" style="height: 64px; width: 60%; margin-left: auto" />
      <div class="skeleton" style="height: 64px; width: 68%" />
    </div>

    <div v-else-if="error" class="card stack">
      <p class="lede">{{ error }}</p>
      <button class="btn btn--primary" type="button" @click="load()">Повторить</button>
    </div>

    <template v-else>
      <div ref="listRef" class="thread" role="log" aria-live="polite">
        <div v-if="messages.length === 0" class="empty">
          <p class="small">Сообщений пока нет. Напишите первым — это анонимно.</p>
        </div>
        <template v-for="message in messages" :key="message.id">
          <div v-if="message.system" class="thread__system" role="status">
            <span>{{ message.text }}</span>
            <span class="thread__system-time">{{ time(message.createdAt) }}</span>
          </div>
          <div v-else class="bubble" :class="{ 'bubble--mine': message.mine }">
            <button
              v-if="message.hasPhoto"
              class="bubble__photo"
              type="button"
              :aria-label="'Открыть фото'"
              :disabled="!photos[message.id]"
              @click="openPhoto(message)"
            >
              <img
                v-if="photos[message.id]"
                :src="photos[message.id]"
                alt="Фото из переписки"
              />
              <AppIcon v-else name="image" :size="24" :stroke-width="1.6" />
            </button>
            <p v-if="message.text" class="bubble__text">
              <template v-for="(part, index) in linkify(message.text)" :key="index">
                <a
                  v-if="part.type === 'link'"
                  class="bubble__link"
                  :href="part.href"
                  target="_blank"
                  rel="noopener noreferrer"
                  @click.prevent="openLink(part.href)"
                >{{ part.text }}</a>
                <template v-else>{{ part.text }}</template>
              </template>
            </p>
            <div class="bubble__meta">
              <span>{{ time(message.createdAt) }}</span>
              <button
                v-if="!message.mine"
                class="bubble__report"
                type="button"
                :aria-label="'Пожаловаться на сообщение'"
                @click="report(message)"
              >
                <AppIcon name="flag" :size="11" :stroke-width="2.4" />
              </button>
            </div>
          </div>
        </template>
      </div>

      <p v-if="chatBlocked" class="error" role="status">
        Переписка остановлена организатором. История доступна только для чтения.
      </p>
      <p v-else-if="campaignStatus === 'completed'" class="hint">
        Кампания завершена, переписка доступна только для чтения.
      </p>

      <form class="composer" @submit.prevent="send">
        <div v-if="attachment" class="composer__preview">
          <img :src="attachment.dataUrl" alt="Фото к отправке" />
          <button
            class="composer__remove"
            type="button"
            aria-label="Убрать фото"
            @click="clearAttachment"
          >
            <AppIcon name="close" :size="12" :stroke-width="2.4" />
          </button>
        </div>
        <div class="composer__row">
          <input
            ref="fileInput"
            class="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            @change="onFile"
          />
          <button
            class="composer__icon"
            type="button"
            aria-label="Прикрепить фото"
            :disabled="readOnly || photoBusy"
            @click="pickFile"
          >
            <AppIcon name="image" :size="20" :stroke-width="2" />
          </button>
          <label class="sr-only" for="message">Сообщение</label>
          <textarea
            id="message"
            v-model="text"
            class="input composer__input"
            rows="1"
            maxlength="1000"
            :disabled="readOnly"
            :placeholder="placeholder"
            @keydown.enter.exact.prevent="send"
          />
          <button
            class="btn btn--primary composer__send"
            type="submit"
            :disabled="sending || readOnly || (!text.trim() && !attachment)"
          >
            <AppIcon name="arrow-up" :size="20" :stroke-width="2.2" />
          </button>
        </div>
      </form>
    </template>

    <Teleport to="body">
      <Transition name="photo-viewer">
        <div
          v-if="viewer"
          class="photo-viewer"
          role="dialog"
          aria-modal="true"
          aria-label="Просмотр фото"
          @click.self="closeViewer"
        >
          <img class="photo-viewer__img" :src="viewer" alt="Фото из переписки" />
          <button
            class="photo-viewer__close"
            type="button"
            aria-label="Закрыть"
            @click="closeViewer"
          >
            <AppIcon name="close" :size="20" :stroke-width="2.2" />
          </button>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<style scoped>
.role-tabs {
  display: flex;
  gap: 6px;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: var(--paper-raised);
}
.role-tabs__item {
  flex: 1;
  min-height: 38px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--ink-soft);
  font-size: 14px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.role-tabs__item--active {
  background: var(--pine-700);
  color: #fff8f0;
}
.role-tabs__badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--berry-600);
  color: #fff8f0;
  font-size: 11px;
  font-weight: 800;
  line-height: 1;
  display: inline-grid;
  place-items: center;
}
.thread__system {
  align-self: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  margin: 2px auto;
  padding: 6px 12px;
  border-radius: 12px;
  background: var(--paper-sunken);
  color: var(--ink-soft);
  font-size: 12px;
  text-align: center;
}
.thread__system-time {
  font-size: 10px;
  opacity: 0.7;
}
.chat-page {
  min-height: calc(100dvh - 90px);
}
.thread {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 240px;
  max-height: 52dvh;
  overflow: auto;
  padding: 4px 2px;
  scroll-behavior: smooth;
}
.bubble {
  max-width: 82%;
  align-self: flex-start;
  background: var(--paper-raised);
  border: 1px solid var(--line);
  border-radius: 18px 18px 18px 6px;
  padding: 10px 12px;
  box-shadow: 0 4px 16px -14px var(--shadow);
}
.bubble--mine {
  align-self: flex-end;
  background: var(--pine-700);
  border-color: var(--pine-700);
  color: #fff8f0;
  border-radius: 18px 18px 6px 18px;
}
.bubble__text {
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 15px;
  line-height: 1.45;
}
.bubble__link {
  color: var(--berry-600);
  text-decoration: underline;
  text-underline-offset: 2px;
  word-break: break-all;
}
.bubble--mine .bubble__link {
  color: var(--moon);
}
.bubble__photo {
  display: grid;
  place-items: center;
  width: min(220px, 100%);
  aspect-ratio: 4 / 3;
  padding: 0;
  margin-bottom: 4px;
  border: 0;
  border-radius: 12px;
  overflow: hidden;
  background: var(--paper-sunken);
  color: var(--ink-soft);
  cursor: zoom-in;
}
.bubble__photo:disabled {
  cursor: default;
}
.bubble--mine .bubble__photo {
  background: rgba(255, 248, 240, 0.16);
  color: #fff8f0;
}
.bubble__photo img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.bubble__meta {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
  font-size: 11px;
  opacity: 0.72;
}
.bubble__report {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  display: grid;
  place-items: center;
  padding: 0;
}
.composer {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 8px;
  border: 1px solid var(--line);
  border-radius: 20px;
  background: var(--paper-raised);
  position: sticky;
  bottom: calc(8px + var(--safe-bottom));
}
.composer__row {
  display: flex;
  align-items: flex-end;
  gap: 8px;
}
.composer__preview {
  position: relative;
  width: 76px;
  height: 76px;
  border-radius: 14px;
  overflow: hidden;
  background: var(--paper-sunken);
  align-self: flex-start;
  margin: 2px 2px 0;
}
.composer__preview img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.composer__remove {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: rgba(20, 28, 25, 0.72);
  color: #fff8f0;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.composer__icon {
  width: 40px;
  min-height: 44px;
  padding: 0;
  border: 0;
  border-radius: 14px;
  background: transparent;
  color: var(--pine-700);
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  cursor: pointer;
}
.composer__icon:disabled {
  opacity: 0.4;
  cursor: default;
}
.composer__input {
  min-height: 42px;
  max-height: 120px;
  border: 0;
  background: transparent;
  resize: none;
  padding: 9px 8px;
}
.composer__send {
  width: 44px;
  min-height: 44px;
  padding: 0;
  border-radius: 14px;
  flex: 0 0 auto;
}
.photo-viewer {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: calc(16px + var(--safe-top)) 12px calc(16px + var(--safe-bottom));
  background: rgba(12, 18, 16, 0.9);
  backdrop-filter: blur(4px);
}
.photo-viewer__img {
  display: block;
  max-width: 100%;
  max-height: 100%;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: 12px;
  box-shadow: 0 24px 60px -20px rgba(0, 0, 0, 0.7);
}
.photo-viewer__close {
  position: absolute;
  top: calc(12px + var(--safe-top));
  right: 12px;
  width: 40px;
  height: 40px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid rgba(255, 248, 240, 0.35);
  background: rgba(20, 28, 25, 0.7);
  color: #fff8f0;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.photo-viewer-enter-active,
.photo-viewer-leave-active {
  transition: opacity 180ms ease;
}
.photo-viewer-enter-from,
.photo-viewer-leave-to {
  opacity: 0;
}
@media (prefers-reduced-motion: reduce) {
  .photo-viewer-enter-active,
  .photo-viewer-leave-active {
    transition: none;
  }
}
</style>
