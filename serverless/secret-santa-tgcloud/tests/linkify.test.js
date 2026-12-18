import test from 'node:test';
import assert from 'node:assert/strict';
import { linkify } from '../miniapp/src/utils/linkify.js';

test('linkifies http links and keeps surrounding text', () => {
  const parts = linkify('Вот ссылка: https://example.com/a?b=1, спасибо!');
  assert.deepEqual(parts, [
    { type: 'text', text: 'Вот ссылка: ' },
    { type: 'link', text: 'https://example.com/a?b=1', href: 'https://example.com/a?b=1' },
    { type: 'text', text: ', спасибо!' },
  ]);
});

test('adds scheme to bare domains and www links', () => {
  const parts = linkify('ozon.ru/product/1 и www.wildberries.ru');
  assert.deepEqual(parts, [
    { type: 'link', text: 'ozon.ru/product/1', href: 'https://ozon.ru/product/1' },
    { type: 'text', text: ' и ' },
    { type: 'link', text: 'www.wildberries.ru', href: 'https://www.wildberries.ru' },
  ]);
});

test('does not linkify emails and plain text', () => {
  assert.deepEqual(linkify('пиши на santa@example.com или 12.30'), [
    { type: 'text', text: 'пиши на santa@example.com или 12.30' },
  ]);
});

test('trims trailing punctuation and keeps inner parens', () => {
  const parts = linkify('(см. https://ru.wikipedia.org/wiki/Ёлка_(значения))');
  assert.deepEqual(parts, [
    { type: 'text', text: '(см. ' },
    {
      type: 'link',
      text: 'https://ru.wikipedia.org/wiki/Ёлка_(значения)',
      href: 'https://ru.wikipedia.org/wiki/Ёлка_(значения)',
    },
    { type: 'text', text: ')' },
  ]);
});
