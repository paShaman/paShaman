import { fail, requirePair } from '../lib/access.js';
import { isMessageVisible } from '../lib/domain/chat.js';
import { getChatMessage } from '../lib/store.js';
import { photoDataUrl } from '../lib/telegram.js';

export default async function (input, ctx) {
  const auth = await requirePair(ctx, input?.campaignId, input?.role);
  if (auth.campaign.status === 'cancelled') fail('CAMPAIGN_CANCELLED', 'Кампания отменена.');
  const message = await getChatMessage(input?.messageId);
  if (
    !message ||
    Number(message.assignmentId) !== Number(auth.assignment.id) ||
    !isMessageVisible(message)
  ) {
    fail('NOT_FOUND', 'Сообщение не найдено.');
  }
  if (!message.photoFileId) fail('NO_PHOTO', 'У этого сообщения нет фото.');

  try {
    const dataUrl = await photoDataUrl(message.photoFileId);
    return { dataUrl };
  } catch (error) {
    console.warn('getChatPhoto failed', error instanceof Error ? error.message : error);
    fail('PHOTO_UNAVAILABLE', 'Фото временно недоступно.');
  }
}
