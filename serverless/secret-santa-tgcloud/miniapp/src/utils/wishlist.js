export const MAX_ITEM_TITLE = 120;

const DERIVED_TITLE_MIN = MAX_ITEM_TITLE - 20;

export function normalizeSpaces(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

export function isTextOnlyItem(item) {
  const comment = normalizeSpaces(item?.comment);
  if (!comment) return false;
  const title = normalizeSpaces(item?.title);
  if (!title) return true;
  if (title === comment) return false;
  return title.length >= DERIVED_TITLE_MIN && comment.startsWith(title);
}

export function isDescribedItem(item) {
  if (isTextOnlyItem(item)) return true;
  const comment = normalizeSpaces(item?.comment);
  return Boolean(comment) && comment === normalizeSpaces(item?.title);
}

export function itemTitle(item) {
  return isTextOnlyItem(item) ? '' : normalizeSpaces(item?.title);
}

export function itemText(item) {
  const comment = String(item?.comment ?? '').trim();
  if (!comment) return '';
  if (isTextOnlyItem(item)) return comment;
  return normalizeSpaces(comment) === normalizeSpaces(item?.title) ? '' : comment;
}
