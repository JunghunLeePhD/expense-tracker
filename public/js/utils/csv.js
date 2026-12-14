/**
 * CSV serialization/parsing, option harvesting, clipboard copy, file encoding, and download helpers.
 */

import { isCancellationItem, normalizeSignedPrice, parsePrice, resolveItemCurrency, serializeLinkedItemIds } from './format.js';
import { getTodayLocalDate } from './date.js';

/**
 * Build UTF-8 BOM CSV string including installment metadata columns.
 */
export function buildCsvContent(items = []) {
  const headers = ['날짜', '통화', '분류', '결제수단', '소유자', '금액', '메모', '할부그룹', '할부회차', '할부개월', '할부총액', '취소여부', '연결항목ID', '취소확인', '미확정'];
  const rows = items.map((item) => {
    const hasInstallment = Boolean(item.installment_group);
    const isCancel = isCancellationItem(item);
    return [
      item.date || '',
      `"${String(resolveItemCurrency(item)).replace(/"/g, '""')}"`,
      `"${String(item.kind || '').replace(/"/g, '""')}"`,
      `"${String(item.method || '').replace(/"/g, '""')}"`,
      `"${String(item.owner || '').replace(/"/g, '""')}"`,
      Number(item.price) || 0,
      `"${String(item.memo || '').replace(/"/g, '""')}"`,
      `"${hasInstallment ? String(item.installment_group).replace(/"/g, '""') : ''}"`,
      hasInstallment && item.installment_index ? Number(item.installment_index) : '',
      hasInstallment && item.installment_total ? Number(item.installment_total) : '',
      hasInstallment && item.installment_total_price ? Number(item.installment_total_price) : '',
      isCancel ? 'Y' : '',
      `"${serializeLinkedItemIds(item.linked_item_ids).replace(/"/g, '""')}"`,
      isCancel && item.is_cancellation_confirmed ? 'Y' : '',
      !isCancel && item.is_unconfirmed ? 'Y' : ''
    ];
  });

  const csvRows = [headers.join(','), ...rows.map((r) => r.join(','))];
  return '\uFEFF' + csvRows.join('\r\n');
}

export function parseCsvRow(str) {
  const row = [];
  let current = '';
  let insideQuotes = false;
  for (let i = 0; i < str.length; i++) {
    const char = str[i];
    if (char === '"') {
      if (insideQuotes && str[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (char === ',' && !insideQuotes) {
      row.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  row.push(current.trim());
  return row;
}

/**
 * Parse CSV text (including optional installment metadata columns) into normalized item payloads.
 */
export function parseCsvToItems(csvText) {
  const lines = String(csvText || '').split(/\r?\n/).filter((line) => line.trim().length > 0);
  if (lines.length < 2) return [];

  const header = parseCsvRow(lines[0]).map((h) => h.replace(/^\uFEFF/, '').toLowerCase());
  const findIndex = (keys) => {
    const exact = header.findIndex((h) => keys.some((k) => h === k));
    if (exact >= 0) return exact;
    return header.findIndex((h) => keys.some((k) => h.includes(k)));
  };

  const dateIdx = findIndex(['날짜', 'date']);
  const currIdx = findIndex(['통화', 'currency', '국가', 'country']);
  const kindIdx = findIndex(['분류', 'kind', 'category']);
  const methodIdx = findIndex(['결제수단', 'method', 'payment']);
  const ownerIdx = findIndex(['소유자', 'owner', 'user']);
  const priceIdx = findIndex(['금액', 'price', 'amount']);
  const memoIdx = findIndex(['메모', 'memo', 'note', 'description']);
  const instGroupIdx = findIndex(['할부그룹', 'installment_group']);
  const instIndexIdx = findIndex(['할부회차', 'installment_index']);
  const instTotalIdx = findIndex(['할부개월', '할부총개월', 'installment_total']);
  const instTotalPriceIdx = findIndex(['할부총액', 'installment_total_price']);
  const cancelIdx = findIndex(['취소여부', '취소', 'is_cancellation', 'cancellation']);
  const linkedIdsIdx = findIndex(['연결항목id', '연결항목', 'linked_item_ids', 'linked_ids']);
  const cancelConfirmedIdx = findIndex(['취소확인', '취소확인여부', 'is_cancellation_confirmed', 'cancellation_confirmed']);
  const unconfirmedIdx = findIndex(['미확정', '미확정여부', 'is_unconfirmed', 'unconfirmed']);

  const items = [];
  for (let i = 1; i < lines.length; i++) {
    const row = parseCsvRow(lines[i]);
    if (row.length < 2) continue;

    const rawPrice = priceIdx >= 0 ? row[priceIdx] : '0';
    const rawNumericPrice = parsePrice(rawPrice);
    const rawCancel = cancelIdx >= 0 ? String(row[cancelIdx] || '').trim().toLowerCase() : '';
    const isCancellation = ['y', 'yes', 'true', '1', '취소'].includes(rawCancel) || rawNumericPrice < 0;
    const rawCancelConfirmed = cancelConfirmedIdx >= 0 ? String(row[cancelConfirmedIdx] || '').trim().toLowerCase() : '';
    const isCancelConfirmed = ['y', 'yes', 'true', '1', '확인'].includes(rawCancelConfirmed);
    const rawUnconfirmed = unconfirmedIdx >= 0 ? String(row[unconfirmedIdx] || '').trim().toLowerCase() : '';
    const isUnconfirmed = ['y', 'yes', 'true', '1', '미확정'].includes(rawUnconfirmed);
    const price = normalizeSignedPrice(rawNumericPrice, isCancellation);
    const curr = currIdx >= 0 ? row[currIdx] : '';
    const rawDate = dateIdx >= 0 ? row[dateIdx] : '';
    const instGroup = instGroupIdx >= 0 ? (row[instGroupIdx] || '').trim() : '';

    const item = {
      date: rawDate || getTodayLocalDate(),
      currency: curr,
      country: curr,
      kind: kindIdx >= 0 ? row[kindIdx] : '',
      method: methodIdx >= 0 ? row[methodIdx] : '',
      owner: ownerIdx >= 0 ? row[ownerIdx] : '',
      price,
      memo: memoIdx >= 0 ? row[memoIdx] : '',
      is_cancellation: isCancellation,
      is_cancellation_confirmed: isCancellation && isCancelConfirmed,
      is_unconfirmed: !isCancellation && isUnconfirmed,
      linked_item_ids: linkedIdsIdx >= 0 ? serializeLinkedItemIds(row[linkedIdsIdx]) : ''
    };

    if (instGroup) {
      item.installment_group = instGroup;
      item.installment_index = instIndexIdx >= 0 ? (Number(row[instIndexIdx]) || 0) : 0;
      item.installment_total = instTotalIdx >= 0 ? (Number(row[instTotalIdx]) || 0) : 0;
      item.installment_total_price = instTotalPriceIdx >= 0 ? parsePrice(row[instTotalPriceIdx]) : 0;
    }

    items.push(item);
  }

  return items;
}

/**
 * Extract unique category options directly from imported expense items.
 */
export function harvestOptionsFromItems(items = []) {
  const optionsMap = new Map();
  for (const it of items) {
    const pairs = [
      ['Currency', resolveItemCurrency(it)],
      ['Kind', it.kind],
      ['Method', it.method],
      ['Owner', it.owner]
    ];
    for (const [category, rawVal] of pairs) {
      const val = String(rawVal || '').trim();
      if (val) {
        optionsMap.set(`${category}:${val}`, { category, option: val });
      }
    }
  }
  return Array.from(optionsMap.values());
}

/**
 * Copy plain text to the clipboard with automatic fallback for non-HTTPS
 * LAN NAS environments (where navigator.clipboard is unavailable) and iOS Safari.
 */
export async function copyTextToClipboard(text) {
  const value = String(text ?? '');

  const canUseClipboardApi =
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function' &&
    (typeof window === 'undefined' || window.isSecureContext !== false);

  if (canUseClipboardApi) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (_) {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document === 'undefined' || !document.body) {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = value;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  textarea.style.fontSize = '16px';
  textarea.style.pointerEvents = 'none';

  const prevSelection = typeof window !== 'undefined' && window.getSelection
    ? window.getSelection()
    : null;
  const savedRanges = [];
  if (prevSelection && prevSelection.rangeCount > 0) {
    for (let i = 0; i < prevSelection.rangeCount; i++) {
      savedRanges.push(prevSelection.getRangeAt(i));
    }
  }

  document.body.appendChild(textarea);
  let copied = false;
  try {
    textarea.focus({ preventScroll: true });
    textarea.select();
    textarea.setSelectionRange(0, value.length);
    copied = typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch (_) {
    copied = false;
  } finally {
    textarea.blur();
    document.body.removeChild(textarea);
    if (prevSelection && savedRanges.length > 0) {
      try {
        prevSelection.removeAllRanges();
        savedRanges.forEach((range) => prevSelection.addRange(range));
      } catch (_) {}
    }
  }

  return Boolean(copied);
}

export function fileToBase64(file) {
  if (!file || typeof FileReader === 'undefined') return Promise.resolve('');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error('파일을 읽을 수 없습니다.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Export items to CSV with UTF-8 BOM for Excel compatibility
 */
export function exportToCsv(items, filename = 'expenses.csv') {
  if (!items || items.length === 0) {
    alert('내보낼 지출 내역이 없습니다.');
    return;
  }

  const csvContent = buildCsvContent(items);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Export SQLite database (.db) file directly from server
 */
export function exportDb() {
  const link = document.createElement('a');
  link.setAttribute('href', '/api/export-db');
  link.setAttribute('download', '');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
