import { APP_URL, MAX_PHOTO_BYTES } from '../lib/config.js';
import { fail, requirePair } from '../lib/access.js';
import { CHAT_LIMIT_HOUR, CHAT_LIMIT_MINUTE, normalizeChatText } from '../lib/domain/chat.js';
import { serializeThreadMessage } from '../lib/serialize.js';
import {
  addChatMessage,
  hitRate,
} from '../lib/store.js';
import { sendMiniApp, uploadPhotoToTelegram } from '../lib/telegram.js';
import { base64ToBytes, detectImageMime } from '../lib/utils.js';

export default async function (input, ctx) {
  const auth = await requirePair(ctx, input?.campaignId, input?.role);
  if (!['drawn', 'gifting'].includes(auth.campaign.status)) {
    fail('CAMPAIGN_CLOSED', 'Переписка доступна только во время вручения.');
  }
  if (auth.assignment.chatBlocked) {
    fail('CHAT_BLOCKED', 'Переписка в этой паре остановлена организатором.');
  }
  const rawPhoto = String(input?.dataBase64 ?? '');
  const hasPhoto = rawPhoto.length > 0;
  const normalized = normalizeChatText(input?.text, { allowEmpty: hasPhoto });
  if (!normalized.ok) {
    fail('VALIDATION', normalized.code === 'LONG' ? 'Сообщение слишком длинное.' : 'Сообщение пустое.');
  }
  const clientMsgId = String(input?.clientMsgId ?? '').trim();
  if (!clientMsgId || clientMsgId.length > 64) {
    fail('VALIDATION', 'Не передан идентификатор сообщения.');
  }

  const minute = await hitRate(`chat1m:${auth.assignment.id}:${auth.tgId}`, CHAT_LIMIT_MINUTE, 60);
  if (!minute.ok) fail('RATE_LIMITED', 'Слишком много сообщений. Подождите минуту.', { retryAfter: minute.retryAfter });
  const hour = await hitRate(`chat1h:${auth.assignment.id}:${auth.tgId}`, CHAT_LIMIT_HOUR, 3600);
  if (!hour.ok) fail('RATE_LIMITED', 'Лимит сообщений на час. Попробуйте позже.', { retryAfter: hour.retryAfter });

  let photoFileId = null;
  if (hasPhoto) {
    if (rawPhoto.length > Math.ceil((MAX_PHOTO_BYTES * 4) / 3) + 16) {
      fail('PHOTO_TOO_BIG', 'Фото больше допустимого размера.');
    }
    const bytes = base64ToBytes(rawPhoto);
    if (!bytes || bytes.length === 0) fail('VALIDATION', 'Не удалось прочитать фото.');
    if (bytes.length > MAX_PHOTO_BYTES) fail('PHOTO_TOO_BIG', 'Фото больше допустимого размера.');
    const mime = detectImageMime(bytes);
    if (!mime) fail('UNSUPPORTED_TYPE', 'Поддерживаются JPEG, PNG и WebP.');
    try {
      photoFileId = await uploadPhotoToTelegram(auth.tgId, bytes, mime);
    } catch (error) {
      console.warn('sendChatMessage photo failed', error instanceof Error ? error.message : error);
      fail('PHOTO_UPLOAD_FAILED', 'Не удалось загрузить фото. Попробуйте ещё раз.');
    }
  }

  const message = await addChatMessage({
    campaignId: auth.campaign.id,
    assignmentId: auth.assignment.id,
    senderRole: auth.role,
    senderUserId: auth.tgId,
    clientMsgId,
    text: normalized.text,
    photoFileId,
  });
  if (!message || Number(message.senderUserId) !== Number(auth.tgId)) {
    fail('VALIDATION', 'Не удалось отправить сообщение. Попробуйте ещё раз.');
  }

  try {
    await sendMiniApp(
      auth.otherUserId,
      '💬 У тебя новое сообщение в Тайном Санте.',
      /^https:\/\//i.test(APP_URL) ? APP_URL : '',
    );
  } catch (error) {
    console.warn('chat notification failed', error instanceof Error ? error.message : error);
  }

  return { message: serializeThreadMessage(message, auth.tgId) };
}
