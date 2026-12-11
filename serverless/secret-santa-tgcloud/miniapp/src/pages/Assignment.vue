<script setup>
import { computed, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue';
import { useRoute } from 'vue-router';
import { call } from '../api/client.js';
import { toast } from '../composables/useSession.js';
import { haptic, openLink } from '../telegram/webapp.js';
import AppIcon from '../components/ui/AppIcon.vue';
import ChatButton from '../components/ui/ChatButton.vue';
import { useUnread } from '../composables/useUnread.js';
import { isTextOnlyItem, itemText, itemTitle } from '../utils/wishlist.js';

const route = useRoute();
const campaignId = Number(route.params.id);
const { unread } = useUnread(campaignId);
const data = ref(null);
const loading = ref(true);
const error = ref('');
const revealed = ref(false);
const photos = reactive({});
const busyItem = ref(null);
const expanded = ref(new Set());
const expandable = ref(new Set());
const hasOutOfBudget = computed(
  () => Boolean(data.value?.wishlist?.some((item) => item.outOfBudget)),
);

function measureExpandable() {
  const next = new Set(expandable.value);
  let changed = false;
  document.querySelectorAll('.gift__text--clamped[data-clamp]').forEach((el) => {
    const id = Number(el.dataset.clamp);
    if (!next.has(id) && el.scrollHeight > el.clientHeight + 1) {
      next.add(id);
      changed = true;
    }
  });
  if (changed) expandable.value = next;
}

function toggleExpanded(id) {
  const next = new Set(expanded.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  expanded.value = next;
}

function scheduleMeasure() {
  nextTick(() => {
    requestAnimationFrame(measureExpandable);
    document.fonts?.ready.then(measureExpandable).catch(() => {});
  });
}

function formatPrice(item) {
  if (item.priceMin == null && item.priceMax == null) return '';
  const formatter = new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: item.currency || 'RUB',
    maximumFractionDigits: 0,
  });
  if (item.priceMin != null && item.priceMax != null && item.priceMin !== item.priceMax) {
    return `${formatter.format(item.priceMin)} — ${formatter.format(item.priceMax)}`;
  }
  return formatter.format(item.priceMin ?? item.priceMax);
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    data.value = await call('getAssignment', { campaignId });
    data.value.wishlist?.forEach((item) => {
      if (item.hasPhoto) loadPhoto(item);
    });
    scheduleMeasure();
    setTimeout(() => {
      revealed.value = true;
      haptic('soft');
    }, 140);
  } catch (e) {
    error.value = e.message || 'Не удалось открыть получателя.';
  } finally {
    loading.value = false;
  }
}

async function loadPhoto(item) {
  if (photos[item.id]) return;
  try {
    const result = await call('getItemPhoto', { campaignId, itemId: item.id });
    photos[item.id] = result.dataUrl;
  } catch {
    // фото временно недоступно
  }
}

async function toggleClaim(item) {
  if (busyItem.value) return;
  busyItem.value = item.id;
  const previous = item.claimed;
  item.claimed = !previous;
  haptic('light');
  try {
    await call('setItemClaimed', {
      campaignId,
      itemId: item.id,
      claimed: item.claimed,
    });
  } catch (e) {
    item.claimed = previous;
    toast(e.message);
  } finally {
    busyItem.value = null;
  }
}

onMounted(() => {
  load();
  window.addEventListener('resize', measureExpandable);
});

onUnmounted(() => {
  window.removeEventListener('resize', measureExpandable);
});
</script>

<template>
  <div class="page">
    <div v-if="loading" class="stack">
      <div class="skeleton" style="height: 200px; border-radius: 26px" />
      <div class="skeleton" style="height: 22px; width: 55%" />
      <div class="skeleton" style="height: 120px" />
    </div>

    <div v-else-if="error" class="card stack">
      <h1 class="h2">Пока не готово</h1>
      <p class="lede">{{ error }}</p>
      <RouterLink :to="`/c/${campaignId}`" class="btn btn--secondary">Вернуться в кампанию</RouterLink>
    </div>

    <template v-else-if="data">
      <div class="reveal" :class="{ 'reveal--open': revealed }">
        <p class="eyebrow" style="color: rgba(255, 248, 240, 0.78)">Ваш получатель</p>
        <h1 class="display" style="color: #fff8f0">{{ data.receiver.name }}</h1>
        <p class="small" style="color: rgba(255, 248, 240, 0.86); margin-top: 6px">
          Подарите что-то от души. Бюджет и правила — в кампании.
        </p>
      </div>

      <div class="card stack">
        <div class="row row--between">
          <h2 class="h2">Вишлист</h2>
          <span class="pill">{{ data.wishlist.length }}</span>
        </div>
        <p class="small muted">
          Отмечайте купленные подарки — получатель этого не увидит.
        </p>
        <p v-if="hasOutOfBudget" class="small warn">
          Отметка «вне бюджета» — желание дороже или дешевле бюджета кампании. Детали можно
          обсудить с получателем в чате.
        </p>

        <div v-if="data.wishlist.length" class="list">
          <div
            v-for="item in data.wishlist"
            :key="item.id"
            class="gift"
            :class="{ 'gift--out': item.outOfBudget }"
          >
            <div class="gift__photo">
              <img v-if="photos[item.id]" :src="photos[item.id]" :alt="item.title" />
              <AppIcon v-else name="image" :size="22" :stroke-width="1.6" />
            </div>
            <div class="gift__body">
              <div v-if="itemTitle(item) || item.outOfBudget" class="gift__head">
                <p v-if="itemTitle(item)" class="gift__title">{{ itemTitle(item) }}</p>
                <span v-if="item.outOfBudget" class="pill pill--warn">Вне бюджета</span>
              </div>
              <template v-if="itemText(item)">
                <p
                  class="gift__text"
                  :class="{
                    'gift__text--lead': isTextOnlyItem(item),
                    'gift__text--clamped': !expanded.has(item.id),
                  }"
                  :data-clamp="item.id"
                >
                  {{ itemText(item) }}
                </p>
                <button
                  v-if="expandable.has(item.id) || expanded.has(item.id)"
                  class="gift__more"
                  type="button"
                  :aria-expanded="expanded.has(item.id)"
                  @click="toggleExpanded(item.id)"
                >
                  {{ expanded.has(item.id) ? 'Свернуть' : 'Показать полностью' }}
                </button>
              </template>
              <a
                v-if="item.url"
                :href="item.url"
                target="_blank"
                rel="noopener noreferrer"
                class="small"
                @click.prevent="openLink(item.url)"
              >
                Открыть ссылку
              </a>
              <div class="gift__actions">
                <span v-if="formatPrice(item)" class="small muted gift__price">{{ formatPrice(item) }}</span>
                <button
                  class="claim"
                  :class="{ 'claim--on': item.claimed }"
                  type="button"
                  :aria-pressed="item.claimed"
                  :aria-label="
                    item.claimed ? 'Снять отметку «куплено»' : 'Отметить как купленное'
                  "
                  :disabled="busyItem === item.id"
                  :title="item.claimed ? 'Снять отметку' : 'Отметить как купленное'"
                  @click="toggleClaim(item)"
                >
                  <AppIcon
                    :name="item.claimed ? 'check' : 'bag'"
                    :size="15"
                    :stroke-width="2.2"
                  />
                  <span>{{ item.claimed ? 'Куплено' : 'Купил(а)' }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        <p v-else class="small muted">Получатель пока не добавил желания. Можно написать в чат и спросить.</p>
      </div>

      <div v-if="data.delivery?.method === 'shipping'" class="card stack">
        <h2 class="h2">Куда отправлять</h2>
        <div v-if="data.delivery.recipientName" class="row row--between">
          <span class="muted small">Кому</span>
          <b>{{ data.delivery.recipientName }}</b>
        </div>
        <div v-if="data.delivery.address" class="stack">
          <span class="muted small">Адрес</span>
          <p style="white-space: pre-wrap">{{ data.delivery.address }}</p>
        </div>
        <div v-if="data.delivery.phone" class="row row--between">
          <span class="muted small">Телефон</span>
          <b>{{ data.delivery.phone }}</b>
        </div>
        <p v-if="data.delivery.comment" class="small muted">{{ data.delivery.comment }}</p>
      </div>
      <div v-else-if="data.delivery" class="card stack">
        <h2 class="h2">Как передать подарок</h2>
        <p class="small muted">
          Получатель выбрал встречу. Договоритесь о времени и месте в чате.
        </p>
        <p v-if="data.delivery.comment" class="small muted">{{ data.delivery.comment }}</p>
      </div>
      <div v-else class="card card--flat stack">
        <p class="small muted">
          Получатель ещё не заполнил адрес. Если нужна доставка, напишите ему в чат.
        </p>
      </div>

      <div class="row">
        <ChatButton
          v-if="data.chatAvailable"
          :to="`/c/${campaignId}/chat?role=santa`"
          label="Чат"
          :unread="unread.santa"
          style="flex: 1"
        />
        <RouterLink :to="`/c/${campaignId}/gift`" class="btn btn--secondary" style="flex: 1">
          Статус подарка
        </RouterLink>
      </div>
    </template>
  </div>
</template>

<style scoped>
.reveal {
  position: relative;
  overflow: hidden;
  border-radius: 26px;
  padding: 24px;
  min-height: 180px;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  background:
    radial-gradient(circle at 78% 18%, rgba(242, 216, 168, 0.55), transparent 42%),
    linear-gradient(145deg, #536f6b, #2e4a44 62%, #72333e);
  transform: translateY(8px) scale(0.985);
  opacity: 0;
  transition:
    transform 420ms cubic-bezier(0.22, 1, 0.36, 1),
    opacity 320ms ease;
}
.reveal--open {
  transform: none;
  opacity: 1;
}
.reveal::after {
  content: '';
  position: absolute;
  inset: 12px;
  border: 1px solid rgba(255, 248, 240, 0.22);
  border-radius: 18px;
  pointer-events: none;
}
.gift {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px;
  border-radius: 16px;
  background: var(--paper-sunken);
}
.gift--out {
  background: color-mix(in srgb, var(--gold-300) 22%, var(--paper-sunken));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--gold-500) 65%, transparent);
}
.gift__photo {
  width: 52px;
  height: 52px;
  border-radius: 12px;
  background: var(--paper);
  display: grid;
  place-items: center;
  overflow: hidden;
  flex: 0 0 auto;
}
.gift__photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.gift__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.gift__head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.gift__title {
  margin: 0;
  font-weight: 700;
  font-size: 15px;
  overflow-wrap: anywhere;
}
.gift__text {
  margin: 0;
  font-size: 13px;
  line-height: 1.45;
  color: var(--ink-soft);
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.gift__text--lead {
  font-size: 15px;
  color: var(--ink);
}
.gift__text--clamped {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 5;
  overflow: hidden;
}
.gift__more {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--pine-700);
  font-size: 13px;
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.gift__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 4px;
}
.gift__price {
  margin-right: auto;
}
.claim {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 10px;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--paper);
  color: var(--pine-900);
  font-size: 12px;
  font-weight: 700;
  flex: 0 0 auto;
}
.claim--on {
  background: var(--pine-700);
  border-color: var(--pine-700);
  color: #fff8f0;
}
.warn {
  color: var(--berry-600);
  font-weight: 600;
}
@media (prefers-reduced-motion: reduce) {
  .reveal {
    transition: none;
    transform: none;
    opacity: 1;
  }
}
</style>
