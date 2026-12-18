import { GAME_URL, SIZES, TZ } from './config.js';

export function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function stripHtml(value) {
  return String(value)
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'");
}

export function visibleLen(value) {
  return stripHtml(value).length;
}

export function splitMessage(text, limit = 3996) {
  if (text.length <= limit) return [text];

  const chunks = [];
  let block = '';
  let isTable = false;
  let header = '';
  let rowCount = 0;

  const flush = () => {
    if (block) chunks.push(isTable ? `<pre>\n${block}\n</pre>` : block);
    block = '';
    isTable = false;
    header = '';
    rowCount = 0;
  };

  // Строки внутри <pre> нельзя разрывать между частями: Telegram отклонит
  // сообщение, у которого открыт <pre> и нет закрывающего. Таблицу режем
  // только по строкам, и каждый кусок получает свои <pre></pre>; повторяем
  // шапку, чтобы следующий кусок был читаемым.
  for (const line of text.split('\n')) {
    if (line === '<pre>') {
      flush();
      isTable = true;
      continue;
    }
    if (line === '</pre>') {
      flush();
      continue;
    }

    if (isTable) {
      const prefix = rowCount === 0 ? 0 : `${header}\n`.length;
      if (block && block.length + line.length + 2 + prefix > limit - 12) {
        flush();
        isTable = true;
        if (header) {
          block = header;
          rowCount = 1;
        }
      }
      if (!block) rowCount = 0;
      block = block ? `${block}\n${line}` : line;
      if (!header) header = line;
      rowCount += 1;
      continue;
    }

    const candidate = block ? `${block}\n${line}` : line;
    if (candidate.length <= limit) {
      block = candidate;
      continue;
    }
    flush();
    let rest = line;
    while (rest.length > limit) {
      chunks.push(rest.slice(0, limit));
      rest = rest.slice(limit);
    }
    block = rest;
  }

  flush();
  return chunks.length > 0 ? chunks : [text];
}

export function nowMoscow() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    hourCycle: 'h23',
  }).format(new Date());
}

export function normalizeSpaces(value) {
  return String(value)
    .replace(/[\r\n\t\u00a0]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validFio(value) {
  const fio = normalizeSpaces(value);
  if (fio.length < 5 || fio.length > 120) return false;
  if (/\d/.test(fio)) return false;

  const words = fio.split(' ').filter(Boolean);
  if (words.length < 2 || words.length > 6) return false;

  return words.every((word) => word.length >= 2 && /^[\p{L}\-.']+$/u.test(word));
}

export function validCompany(value) {
  const company = normalizeSpaces(value);
  return company.length >= 2 && company.length <= 120 && /[\p{L}\p{N}]/u.test(company);
}

export function btn(text, callbackData) {
  return { text, callback_data: callbackData };
}

export function inline(rows) {
  return { inline_keyboard: rows };
}

export function webBtn(text, url) {
  return { text, web_app: { url } };
}

function ticketButton() {
  return btn('🎫 Получить билет', 'reg:ticket');
}

export function registerKeyboard(ticketEnabled = false, regEnabled = true) {
  const rows = [];
  if (regEnabled) rows.push([btn('📝 Заполнить анкету', 'reg:start')]);
  if (ticketEnabled) rows.push([ticketButton()]);
  return rows.length ? inline(rows) : null;
}

export function welcomeKeyboard(registered, ticketEnabled = false, regEnabled = true) {
  const gameRow = [webBtn('🎮 Сыграть в игру', GAME_URL)];
  if (registered) {
    const rows = [
      regEnabled
        ? [btn('✏️ Изменить данные', 'reg:edit'), btn('📋 Моя анкета', 'reg:my')]
        : [btn('📋 Моя анкета', 'reg:my')],
      [btn('🗑 Удалить анкету', 'reg:delete')],
    ];
    if (ticketEnabled) rows.push([ticketButton()]);
    rows.push(gameRow);
    return inline(rows);
  }
  const rows = [];
  if (regEnabled) rows.push([btn('📝 Заполнить анкету', 'reg:start')]);
  if (ticketEnabled) rows.push([ticketButton()]);
  rows.push(gameRow);
  return inline(rows);
}

export function editKeyboard(ticketEnabled = false, regEnabled = true) {
  const rows = [];
  if (regEnabled) rows.push([btn('✏️ Изменить данные', 'reg:edit')]);
  rows.push([btn('🗑 Удалить анкету', 'reg:delete')]);
  if (ticketEnabled) rows.push([ticketButton()]);
  return inline(rows);
}

export function adminTicketKeyboard(enabled) {
  return inline([
    [
      btn(
        enabled ? '⛔️ Отключить для пользователей' : '✅ Включить для пользователей',
        'tk:toggle',
      ),
    ],
    [btn('🔄 Обновить', 'tk:menu')],
  ]);
}

export function adminRegKeyboard(enabled) {
  return inline([
    [btn(enabled ? '⛔️ Остановить приём' : '✅ Возобновить приём', 'rg:toggle')],
    [btn('🔄 Обновить', 'rg:menu')],
  ]);
}

export function sizeKeyboard() {
  const rows = [];
  let row = [];
  for (const size of SIZES) {
    row.push(btn(size, `reg:size:${size}`));
    if (row.length === 3) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);
  rows.push([btn('❌ Отмена', 'reg:cancel')]);
  return inline(rows);
}

export function confirmKeyboard() {
  return inline([
    [btn('✅ Подтвердить', 'reg:save'), btn('✏️ Изменить', 'reg:edit')],
    [btn('❌ Отмена', 'reg:cancel')],
  ]);
}

export function deleteConfirmKeyboard() {
  return inline([[btn('🗑 Да, удалить', 'reg:delete_confirm'), btn('↩️ Отмена', 'reg:delete_cancel')]]);
}

export function adminDeleteKeyboard(targetId, token) {
  return inline([
    [btn('🗑 Да, удалить', `adm:del:${targetId}:${token}`), btn('❌ Отмена', 'adm:cancel')],
  ]);
}

export function adminDeleteAllKeyboard(count) {
  return inline([
    [btn(`🗑 Удалить все (${count})`, 'adm:delall:confirm'), btn('❌ Отмена', 'adm:cancel')],
  ]);
}

export function broadcastConfirmKeyboard(total, hasPhoto = false, noWrapper = false) {
  return inline([
    hasPhoto
      ? [btn('🗑 Убрать картинку', 'bc:nophoto')]
      : [btn('🖼 Добавить картинку', 'bc:photo')],
    [btn(noWrapper ? '🧾 Вернуть обёртку' : '🧾 Убрать обёртку', 'bc:togglewrap')],
    [btn(`✅ Отправить всем (${total})`, 'bc:send'), btn('❌ Отмена', 'bc:cancel')],
  ]);
}

export function recordSummaryHtml(record) {
  return `👤 <b>ФИО:</b> ${esc(record.fio)}\n🏢 <b>Компания:</b> ${esc(
    record.company,
  )}\n👕 <b>Размер:</b> ${esc(record.size)}`;
}

export function confirmHtml(data) {
  return `Проверьте данные анкеты:\n\n👤 <b>ФИО:</b> ${esc(
    data.fio ?? '',
  )}\n🏢 <b>Компания:</b> ${esc(data.company ?? '')}\n👕 <b>Размер:</b> ${esc(
    data.size ?? '',
  )}\n\nВсё верно?`;
}

export function successHtml(record) {
  return `🎉 <b>Анкета заполнена!</b>\n\n${recordSummaryHtml(
    record,
  )}\n\n📅 <b>24.12.2026, Санкт-Петербург</b>\n⛸ 13:30–16:00 — ICEBURG ARENA, Парашютная ул., 11\n🏒 19:00 — СКА Арена, Шанхайские Драконы — Динамо Мск\n\nЖдём вас! 🐐`;
}

export function formatBroadcastHtml(html, noWrapper = false) {
  if (!html) return '';
  if (noWrapper) return html;
  return `📢 <b>Сообщение от GloPro</b>\n──────────\n\n${html}\n\n──────────\n🐐 <i>Корпоратив NY2027</i>`;
}

const ENTITY_WRAP = {
  bold: ['<b>', '</b>'],
  italic: ['<i>', '</i>'],
  underline: ['<u>', '</u>'],
  strikethrough: ['<s>', '</s>'],
  spoiler: ['<tg-spoiler>', '</tg-spoiler>'],
  code: ['<code>', '</code>'],
  pre: ['<pre>', '</pre>'],
  blockquote: ['<blockquote>', '</blockquote>'],
  expandable_blockquote: ['<blockquote expandable>', '</blockquote>'],
};

// Превращает текст сообщения + message.entities в Telegram-HTML, чтобы
// сохранить форматирование (жирный, курсив, ссылки и т.д.) в рассылке.
// Смещения entities считаются в UTF-16 code units — как индексы JS-строк.
export function entitiesToHtml(text, entities) {
  const source = String(text ?? '');
  const items = [];

  for (const entity of Array.isArray(entities) ? entities : []) {
    const start = Number(entity?.offset);
    const end = start + Number(entity?.length);
    if (!Number.isInteger(start) || !Number.isInteger(end)) continue;
    if (start < 0 || end > source.length || end <= start) continue;

    let open = '';
    let close = '';
    const type = String(entity.type ?? '');

    if (type === 'text_link') {
      const url = String(entity.url ?? '');
      if (!url) continue;
      open = `<a href="${esc(url)}">`;
      close = '</a>';
    } else if (type === 'pre' && String(entity.language ?? '')) {
      open = `<pre><code class="language-${esc(entity.language)}">`;
      close = '</code></pre>';
    } else {
      const wrap = ENTITY_WRAP[type];
      if (!wrap) continue;
      [open, close] = wrap;
    }

    items.push({ start, end, open, close });
  }

  items.sort((a, b) => a.start - b.start || b.end - a.end);

  let html = '';
  let pos = 0;
  const stack = [];

  for (const item of items) {
    while (stack.length && stack[stack.length - 1].end <= item.start) {
      const closing = stack.pop();
      html += esc(source.slice(pos, closing.end)) + closing.close;
      pos = closing.end;
    }
    if (item.start < pos) continue;
    html += esc(source.slice(pos, item.start)) + item.open;
    stack.push(item);
    pos = item.start;
  }

  while (stack.length) {
    const closing = stack.pop();
    html += esc(source.slice(pos, closing.end)) + closing.close;
    pos = closing.end;
  }

  return html + esc(source.slice(pos));
}

function charWidth(char) {
  const code = char.codePointAt(0);
  if (code < 0x1100) return 1;
  if (
    code < 0x115f ||
    (code >= 0x2e80 && code < 0xa4d0) ||
    code >= 0xac00
  ) {
    return 2;
  }
  return 1;
}

function displayWidth(value) {
  return Array.from(String(value ?? '')).reduce((sum, char) => sum + charWidth(char), 0);
}

function truncCell(value, width) {
  const chars = Array.from(String(value ?? ''));
  let result = '';
  let used = 0;
  for (const char of chars) {
    const size = charWidth(char);
    if (used + size > width) {
      return `${result}…`;
    }
    result += char;
    used += size;
  }
  return result;
}

export function registrationsTableHtml(records) {
  const header = '№|ФИО|Компания|Размер';
  const body = records
    .map((record, index) =>
      [
        String(index + 1),
        truncCell(record.fio, 30),
        truncCell(record.company, 18),
        truncCell(record.size, 6),
      ]
        .map(esc)
        .join('|'),
    )
    .join('\n');

  return [`<pre>`, header, body, '</pre>'].join('\n');
}

// Rich-сообщение (sendRichMessage): настоящая таблица вместо моноширинного <pre>.
export function registrationsRichTableHtml(records) {
  const cell = (tag, value) => `<${tag}>${esc(value)}</${tag}>`;
  const row = (tag, cells) => `<tr>${cells.map((value) => cell(tag, value)).join('')}</tr>`;

  return [
    '<table bordered>',
    row('th', ['№', 'ФИО', 'Компания', 'Размер']),
    ...records.map((record, index) =>
      row('td', [
        String(index + 1),
        truncCell(record.fio, 60),
        truncCell(record.company, 40),
        record.size,
      ]),
    ),
    '</table>',
  ].join('\n');
}

export function recordVersion(record) {
  return String(record?.createdAt ?? '').replace(/\D/g, '') || '0';
}

function csvQuote(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

export function buildCsv(active, archive) {
  const rows = [
    ...active.map((record) => ({ record, status: 'Активна', deletedAt: '' })),
    ...archive.map((record) => ({
      record,
      status: 'Удалена',
      deletedAt: String(record.deletedAt ?? ''),
    })),
  ];
  rows.sort((a, b) => String(a.record.createdAt).localeCompare(String(b.record.createdAt)));

  const header = [
    'Дата заполнения анкеты',
    'ФИО',
    'Компания',
    'Размер',
    'Telegram ID',
    'Username',
    'Имя в Telegram',
    'Обновлено',
    'Статус',
    'Удалено',
  ].map(csvQuote);

  const lines = [header.join(';')];
  for (const row of rows) {
    const record = row.record;
    lines.push(
      [
        record.createdAt,
        record.fio,
        record.company,
        record.size,
        record.chatId,
        record.username,
        record.tgName,
        record.updatedAt,
        row.status,
        row.deletedAt,
      ]
        .map(csvQuote)
        .join(';'),
    );
  }

  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
