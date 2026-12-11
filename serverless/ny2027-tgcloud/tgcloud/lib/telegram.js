import { api, BotApiError, InputFile } from 'sdk';
import { WELCOME } from './config.js';
import { goatImageBytes } from './goat-image.js';
import { splitMessage, stripHtml, visibleLen } from './utils.js';

export async function sendHtml(chatId, html, keyboard) {
  const chunks = splitMessage(html);
  let allOk = true;

  for (let index = 0; index < chunks.length; index++) {
    const last = index === chunks.length - 1;
    const params = {
      chat_id: chatId,
      text: chunks[index],
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    };
    if (keyboard && last) params.reply_markup = keyboard;

    try {
      await api.sendMessage(params);
      continue;
    } catch (error) {
      if (!(error instanceof BotApiError)) throw error;
      console.warn(`sendMessage HTML failed: ${error.code} ${error.description}`);
    }

    const plain = {
      chat_id: chatId,
      text: stripHtml(chunks[index]),
      disable_web_page_preview: true,
    };
    if (keyboard && last) plain.reply_markup = keyboard;

    try {
      await api.sendMessage(plain);
    } catch (error) {
      console.warn(
        `sendMessage failed: ${error instanceof BotApiError ? `${error.code} ${error.description}` : error}`,
      );
      allOk = false;
    }
  }

  return allOk;
}

export async function sendRich(chatId, html, keyboard) {
  if (html.length <= 32768) {
    const params = {
      chat_id: chatId,
      rich_message: { html: html.replace(/\n/g, '<br>') },
    };
    if (keyboard) params.reply_markup = keyboard;
    try {
      await api.sendRichMessage(params);
      return true;
    } catch (error) {
      if (!(error instanceof BotApiError)) throw error;
      console.warn(`sendRichMessage ${chatId}: ${error.code} ${error.description}`);
    }
  }
  return sendHtml(chatId, html, keyboard);
}

export async function editText(chatId, messageId, text, parseMode, keyboard) {
  if (!messageId) return false;

  const params = {
    chat_id: chatId,
    message_id: messageId,
    text,
    reply_markup: keyboard ?? { inline_keyboard: [] },
  };
  if (parseMode) params.parse_mode = parseMode;

  try {
    await api.editMessageText(params);
    return true;
  } catch (error) {
    if (!(error instanceof BotApiError)) throw error;
    console.warn(`editMessageText failed: ${error.code} ${error.description}`);
    return false;
  }
}

export async function answerCallback(callbackId, text) {
  if (!callbackId) return;
  const params = { callback_query_id: callbackId };
  if (text) params.text = String(text).slice(0, 200);
  try {
    await api.answerCallbackQuery(params);
  } catch (error) {
    if (!(error instanceof BotApiError)) throw error;
    console.warn(`answerCallbackQuery failed: ${error.code} ${error.description}`);
  }
}

// Меню «/» в Telegram — те же команды, что в PHP-версии.
export async function setBotCommands(ticketEnabled = false) {
  const commands = [
    { command: 'start', description: 'Приглашение и анкета' },
    { command: 'my', description: 'Моя анкета' },
  ];
  if (ticketEnabled) {
    commands.push({ command: 'ticket', description: 'Билет на матч' });
  }
  commands.push(
    { command: 'game', description: 'Мини-игра «Новогодний заезд»' },
    { command: 'help', description: 'Помощь' },
    { command: 'cancel', description: 'Отменить заполнение' },
  );

  try {
    await api.setMyCommands({ commands });
    return true;
  } catch (error) {
    console.warn(
      `setMyCommands failed: ${
        error instanceof BotApiError ? `${error.code} ${error.description}` : error
      }`,
    );
    return false;
  }
}

export async function sendWelcome(chatId, registered, keyboard) {
  if (visibleLen(WELCOME) <= 1024) {
    // Основной источник — картинка внутри проекта, без внешнего URL.
    try {
      const photo = new InputFile(goatImageBytes(), 'goat.jpg', { type: 'image/jpeg' });
      await api.sendPhoto({
        chat_id: chatId,
        photo,
        caption: WELCOME,
        parse_mode: 'HTML',
        reply_markup: keyboard,
      });
      return;
    } catch (error) {
      console.warn(
        `sendPhoto embedded failed: ${
          error instanceof BotApiError ? `${error.code} ${error.description}` : error
        }`,
      );
    }
  }

  // Если встроенную картинку отправить не удалось — только текст, без внешних URL.
  await sendHtml(chatId, WELCOME, keyboard);
}

export async function sendCsv(chatId, csv, caption) {
  try {
    const bytes = new TextEncoder().encode(csv);
    const file = new InputFile(bytes, 'ny2027_ankety.csv', { type: 'text/csv' });
    await api.sendDocument({ chat_id: chatId, document: file, caption });
    return true;
  } catch (error) {
    console.warn(
      `sendDocument failed: ${error instanceof BotApiError ? `${error.code} ${error.description}` : error}`,
    );
    return false;
  }
}

function broadcastBlocked(error) {
  if (!(error instanceof BotApiError)) return false;
  const description = String(error.description ?? '');
  return (
    error.code === 403 ||
    (error.code === 400 &&
      (/chat not found/i.test(description) || /deactivated/i.test(description)))
  );
}

function broadcastStatus(chatId, error) {
  if (broadcastBlocked(error)) return 'blocked';

  console.warn(
    `broadcast ${chatId}: ${
      error instanceof BotApiError ? `${error.code} ${error.description}` : error
    }`,
  );
  return 'error';
}

async function sendBroadcastText(chatId, html) {
  try {
    await api.sendMessage({
      chat_id: chatId,
      text: html,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });
    return 'ok';
  } catch (error) {
    return broadcastStatus(chatId, error);
  }
}

// Рассылка с картинкой — двумя сообщениями: сначала фото (sendPhoto без
// подписи, край-в-край), затем текст (sendMessage). Так длинный текст не
// ограничен лимитом подписи к медиа (1024 у обычного аккаунта).
async function sendBroadcastPhoto(chatId, photoFileId, html) {
  try {
    await api.sendPhoto({ chat_id: chatId, photo: photoFileId });
  } catch (error) {
    return broadcastStatus(chatId, error);
  }
  if (!html) return 'ok';
  return sendBroadcastText(chatId, html);
}

export async function broadcastSend(chatId, html, photoFileId) {
  if (!photoFileId) return sendBroadcastText(chatId, html);
  return sendBroadcastPhoto(chatId, photoFileId, html);
}

// Превью для админа — ровно то же, что уйдёт получателям.
export async function sendBroadcastPreview(chatId, html, photoFileId) {
  if (!photoFileId) return sendHtml(chatId, html);

  try {
    await api.sendPhoto({ chat_id: chatId, photo: photoFileId });
  } catch (error) {
    console.warn(
      `broadcast preview photo failed: ${
        error instanceof BotApiError ? `${error.code} ${error.description}` : error
      }`,
    );
    await sendHtml(
      chatId,
      '⚠️ Не удалось отправить картинку. Прикрепите фото заново, иначе рассылка уйдёт без неё.',
    );
    if (!html) return false;
    return sendHtml(chatId, html);
  }

  if (!html) return true;
  return sendHtml(chatId, html);
}
