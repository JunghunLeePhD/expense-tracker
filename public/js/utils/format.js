/**
 * Shared formatting, escaping, numeric parsing, and currency calculation utilities.
 */

export function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function sanitizeOptionValue(value = '') {
  return String(value ?? '').replace(/\s+/g, '');
}

export function parsePrice(price) {
  if (typeof price === 'number') return price;
  if (!price) return 0;
  return String(price)
    .trim()
    .split(/\s+/)
    .map((val) => Number.parseFloat(val.replace(/,/g, '')) || 0)
    .reduce((acc, val) => acc + val, 0);
}

export function parseStrictNumericInput(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : NaN;
  if (val === null || val === undefined) return NaN;
  const trimmed = String(val).trim();
  if (!trimmed) return NaN;
  const parts = trimmed.split(/\s+/);
  let sum = 0;
  for (const p of parts) {
    const n = Number(p.replace(/,/g, ''));
    if (!Number.isFinite(n)) return NaN;
    sum += n;
  }
  return sum;
}

export function formatNumberWithCommas(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (!str) return '';

  return str
    .split(/(\s+)/)
    .map((segment) => {
      if (!segment || /^\s+$/.test(segment)) return segment;
      const cleaned = segment.replace(/,/g, '');
      const match = /^(-?)(\d*)(?:\.(\d*))?$/.exec(cleaned);
      if (!match) return segment;
      const [, sign, intPart, decPart] = match;
      if (!intPart && decPart === undefined) return segment;
      const formattedInt = intPart ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : '';
      if (cleaned.includes('.')) {
        return `${sign}${formattedInt || '0'}.${decPart ?? ''}`;
      }
      return `${sign}${formattedInt}`;
    })
    .join('');
}

export function formatInputElementWithCommas(inputEl) {
  if (!inputEl) return '';
  const raw = inputEl.value;
  const selStart = inputEl.selectionStart;
  const formatted = formatNumberWithCommas(raw);

  if (formatted !== raw) {
    if (typeof selStart === 'number') {
      let nonCommaBefore = 0;
      for (let i = 0; i < selStart; i++) {
        if (raw[i] !== ',') nonCommaBefore++;
      }

      inputEl.value = formatted;

      let newPos = 0;
      let seen = 0;
      while (newPos < formatted.length && seen < nonCommaBefore) {
        if (formatted[newPos] !== ',') seen++;
        newPos++;
      }
      try {
        inputEl.setSelectionRange(newPos, newPos);
      } catch (_) {}
    } else {
      inputEl.value = formatted;
    }
  }
  return formatted;
}

/**
 * Format price as a plain numeric string for clipboard copying.
 * Strips currency symbols/units and thousands separators (commas),
 * preserving only the numeric value (including negative sign and decimals).
 */
export function formatCopyablePrice(amount) {
  let num;
  if (typeof amount === 'number') {
    num = Number.isFinite(amount) ? amount : 0;
  } else if (amount === null || amount === undefined || amount === '') {
    num = 0;
  } else {
    const cleaned = String(amount).trim().replace(/,/g, '');
    const direct = Number(cleaned);
    if (Number.isFinite(direct)) {
      num = direct;
    } else {
      const stripped = cleaned.replace(/[^0-9.\-]/g, '');
      const parsed = Number(stripped);
      num = Number.isFinite(parsed) ? parsed : 0;
    }
  }
  const normalized = Math.round(num * 1000000) / 1000000;
  const safeNum = Object.is(normalized, -0) ? 0 : normalized;
  return safeNum.toLocaleString('en-US', {
    useGrouping: false,
    maximumFractionDigits: 6
  });
}

/**
 * Format a PocketBase record ID into a short display prefix (default 4 chars).
 * Returns empty string for empty/null/undefined input.
 */
export function formatShortId(id, length = 4) {
  if (id === null || id === undefined) return '';
  const trimmed = String(id).trim();
  if (!trimmed) return '';
  const len = Math.max(1, Number(length) || 4);
  return trimmed.slice(0, len);
}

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
 * Return effective price for totals: unconfirmed cancellations contribute 0.
 */
export function getEffectiveItemPrice(item) {
  return isUnconfirmedCancellation(item) ? 0 : (Number(item?.price) || 0);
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

export const CURRENCY_SYMBOL_RULES = [
  { symbol: '₩', aliases: ['korea', '한국', '대한민국', 'kr', 'kor', 'won', 'krw', '원'] },
  { symbol: '$', aliases: ['usa', 'us', '미국', 'usd', '달러', '$'] },
  { symbol: '¥', aliases: ['japan', 'jp', 'jpn', '일본', 'jpy', 'yen', '엔', '¥'] },
  { symbol: '€', aliases: ['europe', 'eu', 'eur', '유럽', '유로', '독일', '프랑스', '스페인', '이탈리아', '€'] },
  { symbol: '£', aliases: ['uk', 'gb', 'gbp', '영국', '파운드', '£'] },
  { symbol: 'CN¥', aliases: ['china', 'cn', 'cny', '중국', '위안'] },
  { symbol: 'NT$', aliases: ['taiwan', 'tw', 'twd', '대만'] },
  { symbol: '₫', aliases: ['vietnam', 'vn', 'vnd', '베트남', '동'] },
  { symbol: '฿', aliases: ['thailand', 'th', 'thb', '태국', '바트'] },
  { symbol: 'S$', aliases: ['singapore', 'sg', 'sgd', '싱가포르'] },
  { symbol: 'A$', aliases: ['australia', 'au', 'aud', '호주'] },
  { symbol: 'C$', aliases: ['canada', 'ca', 'cad', '캐나다'] },
  { symbol: 'CHF ', aliases: ['switzerland', 'ch', 'chf', '스위스'] },
  { symbol: 'HK$', aliases: ['hong kong', 'hk', 'hkd', '홍콩'] },
  { symbol: '₱', aliases: ['philippines', 'ph', 'php', 'peso', '필리핀', '페소'] },
  { symbol: '₹', aliases: ['india', 'in', 'inr', 'rupee', '인도', '루피'] },
  { symbol: 'Rp ', aliases: ['indonesia', 'id', 'idr', 'rupiah', '인도네시아', '루피아'] },
  { symbol: 'RM ', aliases: ['malaysia', 'my', 'myr', 'ringgit', '말레이시아', '링깃'] },
  { symbol: 'NZ$', aliases: ['new zealand', 'nz', 'nzd', '뉴질랜드'] },
  { symbol: 'Mex$', aliases: ['mexico', 'mx', 'mxn', '멕시코'] },
  { symbol: 'R$', aliases: ['brazil', 'br', 'brl', 'real', '브라질', '헤알'] },
  { symbol: 'kr ', aliases: ['sweden', 'se', 'sek', 'krona', '스웨덴', '크로나', 'norway', 'no', 'nok', 'krone', '노르웨이', '크로네', 'denmark', 'dk', 'dkk', '덴마크'] },
  { symbol: 'zł', aliases: ['poland', 'pl', 'pln', 'zloty', '폴란드'] },
  { symbol: '₺', aliases: ['turkey', 'tr', 'try', 'lira', '튀르키예', '터키', '리라'] },
  { symbol: 'AED ', aliases: ['uae', 'ae', 'aed', 'dirham', '아랍에미리트', '두바이', '디르함'] },
  { symbol: 'SAR ', aliases: ['saudi', 'sa', 'sar', 'riyal', '사우디', '리얄'] },
  { symbol: 'Kč', aliases: ['czech', 'cz', 'czk', 'koruna', '체코'] },
  { symbol: 'Ft', aliases: ['hungary', 'hu', 'huf', 'forint', '헝가리'] },
  { symbol: '₪', aliases: ['israel', 'il', 'ils', 'shekel', '이스라엘'] }
];

const CURRENCY_SYMBOL_MAP = new Map(
  CURRENCY_SYMBOL_RULES.flatMap((rule) => rule.aliases.map((alias) => [alias, rule.symbol]))
);

/**
 * Return appropriate currency symbol for a given currency name, code, or legacy country name.
 * Returns empty string if currency is empty or unrecognized (never forcing '원').
 */
export function getCurrencySymbol(currencyOrCountry = '') {
  if (!currencyOrCountry) return '';
  const c = String(currencyOrCountry).trim().toLowerCase();
  return CURRENCY_SYMBOL_MAP.get(c) || '';
}

/**
 * Format currency amount with proper currency unit.
 * Never defaults to 'WON' ('원'). If no currency is specified or recognized,
 * returns only the cleanly formatted number with commas.
 */
export function formatCurrency(amount, currencyOrCountry = '') {
  const raw = Number(amount) || 0;
  const num = Object.is(raw, -0) ? 0 : raw;
  const isNegative = num < 0;
  const formattedAbs = Math.abs(num).toLocaleString(undefined, {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    useGrouping: true
  });
  const symbol = getCurrencySymbol(currencyOrCountry);
  const sign = isNegative ? '-' : '';
  return symbol ? `${sign}${symbol}${formattedAbs}` : `${sign}${formattedAbs}`;
}

export function resolveCurrencyGroupKey(rawCurr = '') {
  const trimmed = String(rawCurr || '').trim();
  const symbol = getCurrencySymbol(trimmed);
  const key = symbol ? `sym:${symbol}` : (trimmed ? `raw:${trimmed.toLowerCase()}` : '__none__');
  return { rawCurr: trimmed, symbol, key };
}

/**
 * Calculate total amount of money grouped by currency with its units.
 * Returns an array of objects: [{ currency, currencies, symbol, total, formatted }]
 */
export function computeCurrencyTotals(items = []) {
  if (!items || items.length === 0) return [];

  const map = new Map();
  for (const item of items) {
    if (isUnconfirmedCancellation(item)) {
      continue;
    }
    const { rawCurr, symbol, key } = resolveCurrencyGroupKey(item.currency || item.country || '');
    const price = Number(item.price) || 0;

    if (!map.has(key)) {
      map.set(key, {
        currency: rawCurr,
        currencies: [],
        symbol,
        total: 0
      });
    }
    const entry = map.get(key);
    entry.total += price;
    if (rawCurr && !entry.currencies.includes(rawCurr)) {
      entry.currencies.push(rawCurr);
    }
    if (!entry.currency && rawCurr) {
      entry.currency = rawCurr;
    }
  }

  const result = [];
  for (const entry of map.values()) {
    let formatted = formatCurrency(entry.total, entry.currency);
    if (!entry.symbol && entry.currency) {
      formatted = `${entry.total.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${entry.currency}`;
    }
    result.push({
      currency: entry.currency,
      currencies: entry.currencies,
      symbol: entry.symbol,
      total: entry.total,
      formatted
    });
  }

  result.sort((a, b) => b.total - a.total);
  return result;
}

/**
 * Format total amount of money into a string grouped by currency with units.
 * e.g. "₩1,250,000 · $350" or "0"
 */
export function formatCurrencyTotals(items = [], separator = ' · ') {
  const totals = computeCurrencyTotals(items);
  if (totals.length === 0) return '0';
  return totals.map((t) => t.formatted).join(separator);
}

/**
 * Format total amount of money into HTML tags with styling spans.
 */
export function formatCurrencyTotalsHtml(items = [], separator = ' · ') {
  const totals = computeCurrencyTotals(items);
  if (totals.length === 0) return '<span class="currency-total-item">0</span>';
  return totals
    .map((t) => {
      const filterVal = t.currencies && t.currencies.length > 0
        ? t.currencies.join(', ')
        : (t.currency || '');
      if (!filterVal) {
        return `<span class="currency-total-item">${t.formatted}</span>`;
      }
      const escapedVal = escapeHtml(filterVal);
      return `<span class="currency-total-item is-clickable" data-filter-type="currency" data-filter-val="${escapedVal}" role="button" tabindex="0" title="'${escapedVal}' 통화 필터링">${t.formatted}</span>`;
    })
    .join(`<span class="currency-total-sep">${separator}</span>`);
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
 */
export function getConnectedItemIds(item, items = []) {
  const directIds = parseLinkedItemIds(item?.linked_item_ids);
  const itemId = String(item?.id || '').trim();
  if (!itemId) return directIds;
  const reverseIds = getReverseLinkedItemIds(itemId, items);
  return parseLinkedItemIds([...directIds, ...reverseIds]).filter((id) => id !== itemId);
}
