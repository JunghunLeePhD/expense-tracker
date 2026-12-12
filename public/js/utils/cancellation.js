/**
 * Cancellation & refund domain helpers, undirected link-graph lookup, and list view-model helpers.
 */

import { escapeHtml, formatShortId, parsePrice } from './format.js';

/**
 * Return true when an item represents a cancellation/refund entry.
 */
export function isCancellationItem(item) {
  if (!item || typeof item !== 'object') return false;
  return Boolean(item.is_cancellation) || Number(item.price) < 0;
}

/**
 * Return true when an item is a confirmed cancellation/refund entry.
 */
export function isConfirmedCancellation(item) {
  return isCancellationItem(item) && Boolean(item.is_cancellation_confirmed);
}

/**
 * Return true when an item is an unconfirmed cancellation/refund entry.
 */
export function isUnconfirmedCancellation(item) {
  return isCancellationItem(item) && !item.is_cancellation_confirmed;
}

/**
 * Return true when an item is unconfirmed (unconfirmed cancellation, or normal item marked is_unconfirmed).
 */
export function isItemUnconfirmed(item) {
  if (!item || typeof item !== 'object') return false;
  if (isCancellationItem(item)) return !item.is_cancellation_confirmed;
  return Boolean(item.is_unconfirmed);
}

/**
 * Return true when an item is confirmed (normal items default to confirmed unless is_unconfirmed is true).
 */
export function isItemConfirmed(item) {
  if (!item || typeof item !== 'object') return false;
  return !isItemUnconfirmed(item);
}

/**
 * Return effective price for totals: unconfirmed items (normal or cancellation) contribute 0.
 */
export function getEffectiveItemPrice(item) {
  return isItemUnconfirmed(item) ? 0 : (Number(item?.price) || 0);
}

/**
 * Normalize a price value with sign: cancellation items are always stored as negative numbers.
 */
export function normalizeSignedPrice(price, isCancellation = false) {
  const numeric = parsePrice(price);
  if (!Number.isFinite(numeric) || numeric === 0) return 0;
  if (isCancellation || numeric < 0) {
    return -Math.abs(numeric);
  }
  return numeric;
}

/**
 * Detect whether a price input should automatically enable or disable cancellation mode.
 * - Any '+' (when appearing after any '-') strips '+' and disables cancellation mode.
 * - Leading minus (e.g. "-", "-15000") or trailing minus on a single number (e.g. "15000-"):
 *   strips the minus sign and enables cancellation mode.
 * - Space-separated arithmetic with negative result (e.g. "5000 -20000"): enables cancellation mode.
 * - Space-separated arithmetic with non-negative result (e.g. "20000 -5000"): leaves normal mode intact.
 */
export function detectMinusCancellationTrigger(rawValue) {
  const str = String(rawValue ?? '');
  const lastPlus = str.lastIndexOf('+');
  const lastMinus = str.lastIndexOf('-');

  if (lastPlus >= 0 && lastPlus > lastMinus) {
    const cleaned = str
      .replace(/^\s*\++\s*/, '')
      .replace(/\s*\++\s*$/, '')
      .replace(/(\S)\++(\S)/g, '$1 $2')
      .replace(/\++/g, '');
    return {
      shouldEnableCancellation: false,
      shouldDisableCancellation: true,
      cleanedValue: cleaned
    };
  }

  if (!str.includes('-')) {
    return { shouldEnableCancellation: false, shouldDisableCancellation: false, cleanedValue: str };
  }
  if (/^\s*-/.test(str)) {
    return {
      shouldEnableCancellation: true,
      shouldDisableCancellation: false,
      cleanedValue: str.replace(/^\s*-+/, '')
    };
  }
  if (/^\S+-\s*$/.test(str.trim())) {
    return {
      shouldEnableCancellation: true,
      shouldDisableCancellation: false,
      cleanedValue: str.replace(/-+\s*$/, '')
    };
  }
  if (parsePrice(str) < 0) {
    return {
      shouldEnableCancellation: true,
      shouldDisableCancellation: false,
      cleanedValue: str
    };
  }
  return { shouldEnableCancellation: false, shouldDisableCancellation: false, cleanedValue: str };
}

/**
 * Parse linked_item_ids (comma-separated string, JSON array string, or array) into deduplicated ID list.
 */
export function parseLinkedItemIds(value) {
  let rawItems = [];
  if (Array.isArray(value)) {
    rawItems = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          rawItems = parsed;
        }
      } catch {
        rawItems = trimmed.split(/[\s,;]+/);
      }
    } else {
      rawItems = trimmed.split(/[\s,;]+/);
    }
  } else if (value != null) {
    rawItems = [String(value)];
  }

  const seen = new Set();
  const result = [];
  for (const item of rawItems) {
    const id = String(item || '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

/**
 * Serialize linked_item_ids into a canonical comma-separated string.
 */
export function serializeLinkedItemIds(value) {
  return parseLinkedItemIds(value).join(',');
}

/**
 * Build an O(N) undirected item & connection lookup from a list of items.
 */
export function buildConnectedItemLookup(items = []) {
  const list = Array.isArray(items) ? items : [];
  const itemById = new Map();
  const connectedMap = new Map();
  const addConnection = (idA, idB) => {
    const a = String(idA || '').trim();
    const b = String(idB || '').trim();
    if (!a || !b || a === b) return;
    if (!connectedMap.has(a)) connectedMap.set(a, []);
    if (!connectedMap.get(a).includes(b)) connectedMap.get(a).push(b);
    if (!connectedMap.has(b)) connectedMap.set(b, []);
    if (!connectedMap.get(b).includes(a)) connectedMap.get(b).push(a);
  };

  for (const item of list) {
    if (item?.id) {
      itemById.set(String(item.id).trim(), item);
    }
  }
  for (const item of list) {
    const itemId = String(item?.id || '').trim();
    if (!itemId) continue;
    for (const linkedId of parseLinkedItemIds(item.linked_item_ids)) {
      addConnection(itemId, linkedId);
    }
  }

  return { itemById, connectedMap };
}

/**
 * Find IDs of other items in `items` that link to `itemId` via linked_item_ids.
 */
export function getReverseLinkedItemIds(itemId, items = []) {
  const cleanId = String(itemId || '').trim();
  if (!cleanId || !Array.isArray(items)) return [];
  return items
    .filter((candidate) => (
      candidate?.id &&
      candidate.id !== cleanId &&
      parseLinkedItemIds(candidate.linked_item_ids).includes(cleanId)
    ))
    .map((candidate) => candidate.id);
}

/**
 * Resolve all undirected linked item IDs for `item` (direct + reverse links), excluding self.
 * Accepts either a prebuilt lookup (`buildConnectedItemLookup`) for O(1) resolution or an items array.
 */
export function getConnectedItemIds(item, itemsOrLookup = []) {
  const directIds = parseLinkedItemIds(item?.linked_item_ids);
  const itemId = String(item?.id || '').trim();
  if (!itemId) return directIds;

  const reverseOrAllIds = itemsOrLookup && itemsOrLookup.connectedMap instanceof Map
    ? (itemsOrLookup.connectedMap.get(itemId) || [])
    : getReverseLinkedItemIds(itemId, itemsOrLookup);
  return parseLinkedItemIds([...directIds, ...reverseOrAllIds]).filter((id) => id !== itemId);
}

/**
 * Derive cancellation and confirmation presentation state (classes, tooltip, desktop/mobile badge HTML) for list rows/cards.
 */
export function getCancellationViewInfo(item) {
  const isCancel = isCancellationItem(item);
  const isConfirmed = isCancel ? isConfirmedCancellation(item) : isItemConfirmed(item);
  const isUnconfirmedNormal = !isCancel && isItemUnconfirmed(item);
  const stateClasses = `${isCancel ? ' is-cancellation' : ''}${isCancel && isConfirmed ? ' is-cancellation-confirmed' : ''}${isUnconfirmedNormal ? ' is-unconfirmed' : ''}`;
  const doubleClickTitle = isCancel
    ? (isConfirmed ? '더블클릭하여 취소 확인 해제' : '더블클릭하여 취소 확인 표시')
    : (isUnconfirmedNormal ? '더블클릭하여 확정 처리' : '더블클릭하여 미확정 처리');
  const desktopBadgeHtml = isCancel
    ? (isConfirmed
      ? '<span class="badge badge-cancellation is-confirmed"><span class="badge-cancel-icon" aria-hidden="true">✓ </span>취소 확인</span>'
      : '<span class="badge badge-cancellation"><span class="badge-cancel-icon" aria-hidden="true">↩️ </span>취소</span>')
    : (isUnconfirmedNormal
      ? '<span class="badge badge-unconfirmed"><span class="badge-unconfirmed-icon" aria-hidden="true">⏳ </span>미확정</span>'
      : '');
  const unconfirmedCardBadgeHtml = isUnconfirmedNormal
    ? '<span class="badge badge-unconfirmed card-unconfirmed-badge"><span class="badge-unconfirmed-icon" aria-hidden="true">⏳ </span>미확정</span>'
    : '';

  return {
    isCancel,
    isConfirmed,
    isUnconfirmedNormal,
    stateClasses,
    doubleClickTitle,
    desktopBadgeHtml,
    unconfirmedCardBadgeHtml
  };
}

/**
 * Render clickable linked-item reference chips (`🔗 #xxxx`) for desktop rows and mobile cards.
 */
export function renderLinkedItemRefButtonsHtml(linkedIds = []) {
  if (!Array.isArray(linkedIds) || linkedIds.length === 0) return '';
  return linkedIds.map((id) => {
    const escapedId = escapeHtml(id);
    const shortId = escapeHtml(formatShortId(id));
    return `<button type="button" class="btn-linked-item-ref" data-linked-id="${escapedId}" title="연결된 항목 보기 (${escapedId})">🔗 #${shortId}</button>`;
  }).join('');
}
