const URL_RE =
  /(?:https?:\/\/[^\s<>"']+|(?:www\.)?(?:[a-z0-9\u0430-\u044f](?:[a-z0-9\u0430-\u044f-]*[a-z0-9\u0430-\u044f])?\.)+(?:ru|su|by|kz|ua|com|org|net|info|biz|io|me|co|tv|app|dev|shop|store|club|pro|online|site|xyz|to|ly|gl|be|de|fr|uk|it|es|nl|pl|us|ca|au|ch|se|no|fi|dk|cz)(?::\d+)?(?:\/[^\s<>"']*)?)/gi;

function trimTrailing(value) {
  let result = value;
  for (;;) {
    const last = result.at(-1);
    if (!last) break;
    if (/[.,;:!?]/.test(last)) {
      result = result.slice(0, -1);
      continue;
    }
    if (last === ')') {
      const opens = result.split('(').length - 1;
      const closes = result.split(')').length - 1;
      if (closes > opens) {
        result = result.slice(0, -1);
        continue;
      }
    }
    if (last === ']') {
      const opens = result.split('[').length - 1;
      const closes = result.split(']').length - 1;
      if (closes > opens) {
        result = result.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return result;
}

function toHref(value) {
  if (/^https?:\/\//i.test(value)) return value;
  return `https://${value}`;
}

export function linkify(text) {
  const source = String(text ?? '');
  if (!source) return [];
  const parts = [];
  let cursor = 0;
  URL_RE.lastIndex = 0;
  for (const match of source.matchAll(URL_RE)) {
    const raw = match[0];
    const start = match.index;
    const prev = start > 0 ? source[start - 1] : '';
    if (prev && /[@\w]/u.test(prev)) continue;
    const url = trimTrailing(raw);
    if (!url) continue;
    if (start > cursor) parts.push({ type: 'text', text: source.slice(cursor, start) });
    parts.push({ type: 'link', text: url, href: toHref(url) });
    cursor = start + url.length;
  }
  if (cursor < source.length) parts.push({ type: 'text', text: source.slice(cursor) });
  return parts;
}
