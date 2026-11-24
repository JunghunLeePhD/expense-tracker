/**
 * Frontend API client for ExpenseTracker (PocketBase Go Backend)
 */

export function parsePrice(price) {
  if (typeof price === 'number') return price;
  if (!price) return 0;
  return String(price)
    .trim()
    .split(/\s+/)
    .map((val) => Number.parseFloat(val.replace(/,/g, '')) || 0)
    .reduce((acc, val) => acc + val, 0);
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

export function addMonthsClamped(dateStr, monthOffset) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return dateStr;
  const origYear = Number(match[1]);
  const origMonth = Number(match[2]); // 1-12
  const origDay = Number(match[3]);   // 1-31

  const totalMonths = origYear * 12 + (origMonth - 1) + monthOffset;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1; // 1-12
  const lastDayOfTarget = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(origDay, lastDayOfTarget);

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}-${String(targetDay).padStart(2, '0')}`;
}

function parseStrictNumericInput(val) {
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

export function computeDefaultInstallmentSplit(totalPrice, months) {
  const nTotal = parseStrictNumericInput(totalPrice);
  const nMonths = Number(months);

  if (!Number.isInteger(nMonths) || nMonths < 2 || nMonths > 120) {
    return { valid: false, error: '개월수는 2~120 사이의 정수여야 합니다.' };
  }
  if (!Number.isFinite(nTotal) || nTotal <= 0) {
    return { valid: false, error: '유효한 총 금액을 입력하세요.' };
  }

  const monthlyPrice = Math.floor(nTotal / nMonths);
  const firstMonthPrice = Math.round((nTotal - monthlyPrice * (nMonths - 1)) * 1000000) / 1000000;

  return {
    valid: true,
    firstMonthPrice,
    monthlyPrice,
    totalPrice: nTotal,
    months: nMonths
  };
}

export function computeInstallmentSchedule({ totalPrice, firstMonthPrice, monthlyPrice, months, startDate, memo }) {
  const nTotal = parseStrictNumericInput(totalPrice);
  const nMonthly = parseStrictNumericInput(monthlyPrice);
  const hasExplicitFirst = firstMonthPrice !== undefined && firstMonthPrice !== null && String(firstMonthPrice).trim() !== '';
  const nFirst = hasExplicitFirst ? parseStrictNumericInput(firstMonthPrice) : NaN;
  const nMonths = Number(months);
  const baseDate = String(startDate || '').trim();
  const baseMemo = String(memo || '').trim();

  if (!Number.isInteger(nMonths) || nMonths < 2 || nMonths > 120) {
    return { valid: false, error: '개월수는 2~120 사이의 정수여야 합니다.' };
  }
  if (!Number.isFinite(nTotal) || nTotal <= 0) {
    return { valid: false, error: '유효한 총 금액을 입력하세요.' };
  }
  if (!Number.isFinite(nMonthly) || nMonthly < 0) {
    return { valid: false, error: '유효한 나머지 달 금액을 입력하세요.' };
  }
  if (hasExplicitFirst && (!Number.isFinite(nFirst) || nFirst < 0)) {
    return { valid: false, error: '유효한 첫 달 금액을 입력하세요.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) {
    return { valid: false, error: '유효한 날짜(YYYY-MM-DD)를 입력하세요.' };
  }

  let resolvedFirstMonthPrice;
  if (hasExplicitFirst) {
    resolvedFirstMonthPrice = Math.round(nFirst * 1000000) / 1000000;
    const actualSum = Math.round((resolvedFirstMonthPrice + nMonthly * (nMonths - 1)) * 1000000) / 1000000;
    if (Math.abs(actualSum - nTotal) >= 1e-6) {
      return {
        valid: false,
        error: `할부 금액 합계(${formatNumberWithCommas(actualSum)})가 총 금액(${formatNumberWithCommas(nTotal)})과 일치하지 않습니다.`
      };
    }
  } else {
    resolvedFirstMonthPrice = Math.round((nTotal - nMonthly * (nMonths - 1)) * 1000000) / 1000000;
    if (resolvedFirstMonthPrice < 0) {
      return { valid: false, error: '총 금액이 나머지 달 할부금 합계보다 작습니다.' };
    }
  }

  const schedule = [];
  for (let i = 0; i < nMonths; i++) {
    schedule.push({
      index: i + 1,
      total: nMonths,
      date: addMonthsClamped(baseDate, i),
      price: i === 0 ? resolvedFirstMonthPrice : nMonthly,
      memo: baseMemo ? `${baseMemo} (${i + 1}/${nMonths})` : `할부 (${i + 1}/${nMonths})`
    });
  }

  return {
    valid: true,
    firstMonthPrice: resolvedFirstMonthPrice,
    monthlyPrice: nMonthly,
    totalPrice: nTotal,
    months: nMonths,
    schedule
  };
}

/**
 * Return today's date in the user's local timezone as "YYYY-MM-DD"
 */
export function getTodayLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const KOREAN_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/**
 * Return 0 (Sun) .. 6 (Sat) for a valid YYYY-MM-DD date string, or -1 if invalid.
 * Uses UTC components to remain deterministic across all client timezones.
 */
export function getWeekdayIndex(dateStr = '') {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || '').trim());
  if (!match) return -1;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return -1;
  }
  return utcDate.getUTCDay();
}

/**
 * Return Korean weekday label ('일'..'토' or '일요일'..'토요일') for YYYY-MM-DD.
 */
export function getKoreanWeekday(dateStr = '', { long = false } = {}) {
  const idx = getWeekdayIndex(dateStr);
  if (idx < 0) return '';
  return long ? `${KOREAN_WEEKDAYS[idx]}요일` : KOREAN_WEEKDAYS[idx];
}

/**
 * Format YYYY-MM-DD with Korean weekday:
 * - default: "2026-11-24 (화)"
 * - short:   "26-11-24 (화)"
 */
export function formatDateWithWeekday(dateStr = '', { short = false } = {}) {
  const raw = String(dateStr || '').trim();
  if (!raw) return '';
  const weekday = getKoreanWeekday(raw);
  const base = short && raw.length >= 10 ? raw.slice(2) : raw;
  return weekday ? `${base} (${weekday})` : base;
}

/**
 * Return date range string for the current month: "YYYY-MM-01 YYYY-MM-lastDay"
 */
export function getCurrentMonthRange() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return `${start} ${end}`;
}

/**
 * Return appropriate currency symbol for a given currency name, code, or legacy country name.
 * Returns empty string if currency is empty or unrecognized (never forcing '원').
 */
export function getCurrencySymbol(currencyOrCountry = '') {
  if (!currencyOrCountry) return '';
  const c = String(currencyOrCountry).trim().toLowerCase();
  
  // South Korea / KRW / Won
  if (c === 'korea' || c === '한국' || c === '대한민국' || c === 'kr' || c === 'kor' || c === 'won' || c === 'krw' || c === '원') {
    return '₩';
  }
  // United States / USD
  if (c === 'usa' || c === 'us' || c === '미국' || c === 'usd' || c === '달러' || c === '$') {
    return '$';
  }
  // Japan / JPY / Yen
  if (c === 'japan' || c === 'jp' || c === 'jpn' || c === '일본' || c === 'jpy' || c === 'yen' || c === '엔' || c === '¥') {
    return '¥';
  }
  // Europe / EUR / Euro
  if (c === 'europe' || c === 'eu' || c === 'eur' || c === '유럽' || c === '유로' || c === '독일' || c === '프랑스' || c === '스페인' || c === '이탈리아' || c === '€') {
    return '€';
  }
  // United Kingdom / GBP / Pound
  if (c === 'uk' || c === 'gb' || c === 'gbp' || c === '영국' || c === '파운드' || c === '£') {
    return '£';
  }
  // China / CNY / Yuan
  if (c === 'china' || c === 'cn' || c === 'cny' || c === '중국' || c === '위안') {
    return 'CN¥';
  }
  // Taiwan / TWD
  if (c === 'taiwan' || c === 'tw' || c === 'twd' || c === '대만') {
    return 'NT$';
  }
  // Vietnam / VND
  if (c === 'vietnam' || c === 'vn' || c === 'vnd' || c === '베트남' || c === '동') {
    return '₫';
  }
  // Thailand / THB / Baht
  if (c === 'thailand' || c === 'th' || c === 'thb' || c === '태국' || c === '바트') {
    return '฿';
  }
  // Singapore / SGD
  if (c === 'singapore' || c === 'sg' || c === 'sgd' || c === '싱가포르') {
    return 'S$';
  }
  // Australia / AUD
  if (c === 'australia' || c === 'au' || c === 'aud' || c === '호주') {
    return 'A$';
  }
  // Canada / CAD
  if (c === 'canada' || c === 'ca' || c === 'cad' || c === '캐나다') {
    return 'C$';
  }
  // Switzerland / CHF
  if (c === 'switzerland' || c === 'ch' || c === 'chf' || c === '스위스') {
    return 'CHF ';
  }
  // Hong Kong / HKD
  if (c === 'hong kong' || c === 'hk' || c === 'hkd' || c === '홍콩') {
    return 'HK$';
  }
  // Philippines / PHP
  if (c === 'philippines' || c === 'ph' || c === 'php' || c === 'peso' || c === '필리핀' || c === '페소') {
    return '₱';
  }
  // India / INR
  if (c === 'india' || c === 'in' || c === 'inr' || c === 'rupee' || c === '인도' || c === '루피') {
    return '₹';
  }
  // Indonesia / IDR
  if (c === 'indonesia' || c === 'id' || c === 'idr' || c === 'rupiah' || c === '인도네시아' || c === '루피아') {
    return 'Rp ';
  }
  // Malaysia / MYR
  if (c === 'malaysia' || c === 'my' || c === 'myr' || c === 'ringgit' || c === '말레이시아' || c === '링깃') {
    return 'RM ';
  }
  // New Zealand / NZD
  if (c === 'new zealand' || c === 'nz' || c === 'nzd' || c === '뉴질랜드') {
    return 'NZ$';
  }
  // Mexico / MXN
  if (c === 'mexico' || c === 'mx' || c === 'mxn' || c === '멕시코') {
    return 'Mex$';
  }
  // Brazil / BRL
  if (c === 'brazil' || c === 'br' || c === 'brl' || c === 'real' || c === '브라질' || c === '헤알') {
    return 'R$';
  }
  // Sweden / SEK
  if (c === 'sweden' || c === 'se' || c === 'sek' || c === 'krona' || c === '스웨덴' || c === '크로나') {
    return 'kr ';
  }
  // Norway / NOK
  if (c === 'norway' || c === 'no' || c === 'nok' || c === 'krone' || c === '노르웨이' || c === '크로네') {
    return 'kr ';
  }
  // Denmark / DKK
  if (c === 'denmark' || c === 'dk' || c === 'dkk' || c === '덴마크') {
    return 'kr ';
  }
  // Poland / PLN
  if (c === 'poland' || c === 'pl' || c === 'pln' || c === 'zloty' || c === '폴란드') {
    return 'zł';
  }
  // Turkey / TRY
  if (c === 'turkey' || c === 'tr' || c === 'try' || c === 'lira' || c === '튀르키예' || c === '터키' || c === '리라') {
    return '₺';
  }
  // UAE / AED
  if (c === 'uae' || c === 'ae' || c === 'aed' || c === 'dirham' || c === '아랍에미리트' || c === '두바이' || c === '디르함') {
    return 'AED ';
  }
  // Saudi Arabia / SAR
  if (c === 'saudi' || c === 'sa' || c === 'sar' || c === 'riyal' || c === '사우디' || c === '리얄') {
    return 'SAR ';
  }
  // Czech Republic / CZK
  if (c === 'czech' || c === 'cz' || c === 'czk' || c === 'koruna' || c === '체코') {
    return 'Kč';
  }
  // Hungary / HUF
  if (c === 'hungary' || c === 'hu' || c === 'huf' || c === 'forint' || c === '헝가리') {
    return 'Ft';
  }
  // Israel / ILS
  if (c === 'israel' || c === 'il' || c === 'ils' || c === 'shekel' || c === '이스라엘') {
    return '₪';
  }

  return '';
}

/**
 * Format currency amount with proper currency unit.
 * Never defaults to 'WON' ('원'). If no currency is specified or recognized,
 * returns only the cleanly formatted number with commas.
 */
export function formatCurrency(amount, currencyOrCountry = '') {
  const num = Number(amount) || 0;
  // Ensure thousands separators are explicitly applied.
  // Using 'en-US' or default locale usually handles this, 
  // but explicit useGrouping: true ensures it.
  const formattedNum = num.toLocaleString(undefined, { 
    minimumFractionDigits: 0, 
    maximumFractionDigits: 2,
    useGrouping: true 
  });
  const symbol = getCurrencySymbol(currencyOrCountry);
  return symbol ? `${symbol}${formattedNum}` : formattedNum;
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
 * Copy plain text to the clipboard with automatic fallback for non-HTTPS
 * LAN NAS environments (where navigator.clipboard is unavailable) and iOS Safari.
 * Returns true if the copy succeeded, false otherwise.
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

/**
 * Calculate total amount of money grouped by currency with its units.
 * Returns an array of objects: [{ currency, symbol, total, formatted }]
 */
export function computeCurrencyTotals(items = []) {
  if (!items || items.length === 0) return [];

  const map = new Map();
  for (const item of items) {
    const rawCurr = (item.currency || item.country || '').trim();
    const symbol = getCurrencySymbol(rawCurr);
    const key = symbol ? `sym:${symbol}` : (rawCurr ? `raw:${rawCurr.toLowerCase()}` : '__none__');
    const price = Number(item.price) || 0;

    if (!map.has(key)) {
      map.set(key, {
        currency: rawCurr,
        currencies: [],
        symbol: symbol,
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

  // Sort descending by total amount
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
  return totals.map(t => t.formatted).join(separator);
}

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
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
      const escapedVal = escapeHtmlAttr(filterVal);
      return `<span class="currency-total-item is-clickable" data-filter-type="currency" data-filter-val="${escapedVal}" role="button" tabindex="0" title="'${escapedVal}' 통화 필터링">${t.formatted}</span>`;
    })
    .join(`<span class="currency-total-sep">${separator}</span>`);
}

/**
 * Group items by normalized currency identity (matching computeCurrencyTotals).
 * Sorted by item count descending, then total amount descending.
 */
export function groupItemsByCurrency(items = []) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const map = new Map();
  for (const item of items) {
    const rawCurr = String(item.currency || item.country || '').trim();
    const symbol = getCurrencySymbol(rawCurr);
    const key = symbol ? `sym:${symbol}` : (rawCurr ? `raw:${rawCurr.toLowerCase()}` : '__none__');
    const price = Number(item.price) || 0;

    if (!map.has(key)) {
      const label = rawCurr
        ? (symbol && rawCurr !== symbol ? `${symbol} ${rawCurr}` : rawCurr)
        : '미지정';
      map.set(key, { key, currency: rawCurr, symbol, label, items: [], total: 0, count: 0 });
    }
    const group = map.get(key);
    group.items.push(item);
    group.total += price;
    group.count += 1;
    if (!group.currency && rawCurr) {
      group.currency = rawCurr;
      group.label = symbol && rawCurr !== symbol ? `${symbol} ${rawCurr}` : rawCurr;
    }
  }

  return Array.from(map.values()).sort((a, b) => (b.count - a.count) || (b.total - a.total));
}

/**
 * Compute category or owner breakdown strictly within a single-currency item list.
 */
export function computeStatsBreakdown(items = [], key = 'kind') {
  const total = items.reduce((acc, item) => acc + (Number(item.price) || 0), 0);
  if (total === 0) return { total: 0, groups: [] };

  const map = new Map();
  for (const item of items) {
    const name = item[key] || '미지정';
    const price = Number(item.price) || 0;
    if (!map.has(name)) {
      map.set(name, { amount: 0, items: [] });
    }
    const entry = map.get(name);
    entry.amount += price;
    entry.items.push(item);
  }

  const groups = Array.from(map.entries())
    .map(([name, data]) => {
      const percent = (data.amount / total) * 100;
      return {
        name,
        amount: data.amount,
        items: data.items,
        formattedAmount: formatCurrencyTotals(data.items),
        percent: percent.toFixed(1),
        percentNum: percent
      };
    })
    .sort((a, b) => (b.percentNum - a.percentNum) || (b.amount - a.amount) || a.name.localeCompare(b.name));

  return { total, groups };
}

/**
 * Classify active date filter relative to local today for period-aware stats.
 */
export function analyzeStatsPeriod(dateFilter = '', now = new Date()) {
  const trimmed = String(dateFilter || '').trim();
  if (!trimmed) {
    return { kind: 'all', daysInMonth: 0, daysElapsed: 0, daysRemaining: 0 };
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length === 2) {
    const startMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parts[0]);
    const endMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(parts[1]);
    if (startMatch && endMatch) {
      const sy = Number(startMatch[1]);
      const sm = Number(startMatch[2]);
      const sd = Number(startMatch[3]);
      const ey = Number(endMatch[1]);
      const em = Number(endMatch[2]);
      const ed = Number(endMatch[3]);
      const lastDay = new Date(sy, sm, 0).getDate();
      if (sy === ey && sm === em && sd === 1 && ed === lastDay) {
        const curY = now.getFullYear();
        const curM = now.getMonth() + 1;
        if (sy === curY && sm === curM) {
          const daysElapsed = Math.max(1, now.getDate());
          const daysRemaining = Math.max(1, lastDay - now.getDate() + 1);
          return { kind: 'current-month', year: sy, month: sm, daysInMonth: lastDay, daysElapsed, daysRemaining };
        }
        if (sy < curY || (sy === curY && sm < curM)) {
          return { kind: 'past-month', year: sy, month: sm, daysInMonth: lastDay, daysElapsed: lastDay, daysRemaining: 0 };
        }
        return { kind: 'future-month', year: sy, month: sm, daysInMonth: lastDay, daysElapsed: 0, daysRemaining: lastDay };
      }
    }
  }

  return { kind: 'custom', daysInMonth: 0, daysElapsed: 0, daysRemaining: 0 };
}

/**
 * Compute a clean Y-axis upper bound divisible into 4 equal grid intervals.
 */
export function computeNiceChartMax(maxValue) {
  const raw = Number(maxValue);
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const exp = Math.floor(Math.log10(raw));
  const base = Math.pow(10, exp);
  const frac = raw / base;
  const candidates = [1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8, 10];
  const chosen = candidates.find((c) => frac <= c) || 10;
  return Number((chosen * base).toPrecision(6));
}

/**
 * Format Y-axis tick values compactly with the active currency symbol.
 */
export function formatChartAxisTick(amount, currencyOrCountry = '') {
  const num = Number(amount) || 0;
  const symbol = getCurrencySymbol(currencyOrCountry);
  if (num === 0) return `${symbol}0`;

  if (symbol === '₩' && num >= 10000 && num % 1000 === 0) {
    const man = Number((num / 10000).toFixed(2));
    return `${symbol}${man}만`;
  }
  if (symbol !== '₩' && num >= 1000 && num % 100 === 0) {
    const k = Number((num / 1000).toFixed(2));
    return `${symbol}${k}k`;
  }
  return formatCurrency(num, currencyOrCountry);
}

/**
 * Build chronological daily stacked bar series grouped by date and stacked by category (`kind`),
 * aggregating across all owners for a single currency scope and optional category filter.
 */
export function computeDailyCategorySeries(items = [], options = {}) {
  const { dateFilter = '', kindFilter = '', kindFilters = null, categoryOrder = null } = options || {};
  const activeKindFilter = String(kindFilter || '').trim();
  const hasMultiKindFilter = Array.isArray(kindFilters) || kindFilters instanceof Set;
  const allowedKindsSet = hasMultiKindFilter
    ? new Set(Array.from(kindFilters, (k) => String(k || '').trim() || '미지정'))
    : (activeKindFilter ? new Set([activeKindFilter]) : null);
  const list = Array.isArray(items) ? items : [];

  const categoryTotals = new Map();
  const allDatesSet = new Set();
  const dailyMap = new Map();

  for (const item of list) {
    const dateKey = normalizeItemDateKey(item?.date);
    const kindName = String(item?.kind || '').trim() || '미지정';
    const price = Math.max(0, Number(item?.price) || 0);

    allDatesSet.add(dateKey);
    categoryTotals.set(kindName, (categoryTotals.get(kindName) || 0) + price);

    if (allowedKindsSet && !allowedKindsSet.has(kindName)) {
      continue;
    }

    if (!dailyMap.has(dateKey)) {
      dailyMap.set(dateKey, new Map());
    }
    const dayKinds = dailyMap.get(dateKey);
    dayKinds.set(kindName, (dayKinds.get(kindName) || 0) + price);
  }

  const orderedCategories = [];
  const seenCategories = new Set();
  if (Array.isArray(categoryOrder)) {
    for (const name of categoryOrder) {
      const normalized = String(name || '').trim() || '미지정';
      if (categoryTotals.has(normalized) && !seenCategories.has(normalized)) {
        orderedCategories.push(normalized);
        seenCategories.add(normalized);
      }
    }
  }
  const remainingCategories = Array.from(categoryTotals.entries())
    .filter(([name]) => !seenCategories.has(name))
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
  const categories = [...orderedCategories, ...remainingCategories];

  let timelineDates = [];
  let isContinuousRange = false;
  const rangeParts = String(dateFilter || '').trim().split(/\s+/);
  if (
    rangeParts.length === 2 &&
    /^\d{4}-\d{2}-\d{2}$/.test(rangeParts[0]) &&
    /^\d{4}-\d{2}-\d{2}$/.test(rangeParts[1])
  ) {
    const [sy, sm, sd] = rangeParts[0].split('-').map(Number);
    const [ey, em, ed] = rangeParts[1].split('-').map(Number);
    const startUtc = Date.UTC(sy, sm - 1, sd);
    const endUtc = Date.UTC(ey, em - 1, ed);
    const spanDays = Math.floor((endUtc - startUtc) / 86400000) + 1;
    if (spanDays >= 1 && spanDays <= 45) {
      isContinuousRange = true;
      const rangeSet = new Set(allDatesSet);
      for (let t = startUtc; t <= endUtc; t += 86400000) {
        const dt = new Date(t);
        const iso = `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
        rangeSet.add(iso);
      }
      timelineDates = Array.from(rangeSet).sort();
    }
  }

  if (timelineDates.length === 0) {
    timelineDates = Array.from(allDatesSet).sort();
  }

  const isoDates = timelineDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  const distinctMonths = new Set(isoDates.map((d) => d.slice(0, 7)));
  const distinctYears = new Set(isoDates.map((d) => d.slice(0, 4)));
  const singleMonthLabels = distinctMonths.size <= 1;
  const singleYearLabels = distinctYears.size <= 1;

  const formatShortDateLabel = (dateStr) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
    const month = Number(dateStr.slice(5, 7));
    const day = Number(dateStr.slice(8, 10));
    if (singleMonthLabels) return String(day);
    if (singleYearLabels) return `${month}/${day}`;
    return `${dateStr.slice(2, 4)}.${month}/${day}`;
  };

  let maxDayTotal = 0;
  const rawDays = timelineDates.map((dateStr) => {
    const dayKinds = dailyMap.get(dateStr) || new Map();
    let dayTotal = 0;
    const entries = [];
    for (const kind of categories) {
      const amount = dayKinds.get(kind) || 0;
      if (amount > 0) {
        dayTotal += amount;
        entries.push({ kind, amount });
      }
    }
    if (dayTotal > maxDayTotal) {
      maxDayTotal = dayTotal;
    }
    return {
      date: dateStr,
      shortLabel: formatShortDateLabel(dateStr),
      total: dayTotal,
      entries
    };
  });

  const yMax = maxDayTotal > 0 ? computeNiceChartMax(maxDayTotal) : 0;
  const ticks = yMax > 0 ? [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax] : [0];

  let totalAmount = 0;
  let activeDaysCount = 0;
  const days = rawDays.map((day) => {
    if (day.total > 0) {
      totalAmount += day.total;
      activeDaysCount += 1;
    }
    const heightPercentOfMax = yMax > 0 ? (day.total / yMax) * 100 : 0;
    const segments = day.entries.map((entry) => ({
      kind: entry.kind,
      amount: entry.amount,
      percentOfDay: day.total > 0 ? Number(((entry.amount / day.total) * 100).toFixed(1)) : 0,
      heightPercent: day.total > 0 ? (entry.amount / day.total) * 100 : 0
    }));
    return {
      date: day.date,
      shortLabel: day.shortLabel,
      total: day.total,
      heightPercent: heightPercentOfMax,
      segments
    };
  });

  return {
    days,
    categories,
    activeKindFilter,
    activeKindFilters: allowedKindsSet ? Array.from(allowedKindsSet) : null,
    maxDayTotal,
    yMax,
    ticks,
    totalAmount,
    activeDaysCount,
    isContinuousRange,
    singleMonthLabels
  };
}

/**
 * Normalize an item date value to YYYY-MM-DD (or trimmed string / '미지정').
 */
export function normalizeItemDateKey(dateVal = '') {
  const raw = String(dateVal || '').trim();
  if (!raw) return '미지정';
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
}

/**
 * Filter items by an optional array or Set of active category (`kind`) names.
 * When `selectedKinds` is null or undefined, returns the input list unmodified.
 */
export function filterItemsByKinds(items = [], selectedKinds = null) {
  const list = Array.isArray(items) ? items : [];
  if (selectedKinds === null || selectedKinds === undefined) {
    return list;
  }
  const allowedSet = selectedKinds instanceof Set
    ? selectedKinds
    : new Set(Array.from(selectedKinds, (k) => String(k || '').trim() || '미지정'));
  if (allowedSet.size === 0) {
    return [];
  }
  return list.filter((item) => {
    const kindName = String(item?.kind || '').trim() || '미지정';
    return allowedSet.has(kindName);
  });
}

/**
 * Filter items by an optional selected chart date (`YYYY-MM-DD`).
 * When `selectedDate` is null, undefined, or blank, returns the input list unmodified.
 */
export function filterItemsByDate(items = [], selectedDate = null) {
  const list = Array.isArray(items) ? items : [];
  const target = String(selectedDate || '').trim();
  if (!target) {
    return list;
  }
  const normalizedTarget = normalizeItemDateKey(target);
  return list.filter((item) => normalizeItemDateKey(item?.date) === normalizedTarget);
}

/**
 * Filter items using both optional chart category selection and optional chart date selection.
 */
export function filterItemsByChartSelection(items = [], selectedKinds = null, selectedDate = null) {
  return filterItemsByDate(filterItemsByKinds(items, selectedKinds), selectedDate);
}

/**
 * Build UTF-8 BOM CSV string including installment metadata columns.
 */
export function buildCsvContent(items = []) {
  const headers = ['날짜', '통화', '분류', '결제수단', '소유자', '금액', '메모', '할부그룹', '할부회차', '할부개월', '할부총액'];
  const rows = items.map(item => {
    const hasInstallment = Boolean(item.installment_group);
    return [
      item.date || '',
      `"${String(item.currency || item.country || '').replace(/"/g, '""')}"`,
      `"${String(item.kind || '').replace(/"/g, '""')}"`,
      `"${String(item.method || '').replace(/"/g, '""')}"`,
      `"${String(item.owner || '').replace(/"/g, '""')}"`,
      Number(item.price) || 0,
      `"${String(item.memo || '').replace(/"/g, '""')}"`,
      `"${hasInstallment ? String(item.installment_group).replace(/"/g, '""') : ''}"`,
      hasInstallment && item.installment_index ? Number(item.installment_index) : '',
      hasInstallment && item.installment_total ? Number(item.installment_total) : '',
      hasInstallment && item.installment_total_price ? Number(item.installment_total_price) : ''
    ];
  });

  const csvRows = [headers.join(','), ...rows.map(r => r.join(','))];
  return '\uFEFF' + csvRows.join('\r\n');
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
 * Return all matching items for CSV export, fetching remaining pages when truncated.
 */
export async function fetchAllItemsForExport(filters = {}, currentItems = [], pagination = {}, onProgress = null) {
  if (pagination?.hasMore) {
    return await api.getItems(filters, onProgress);
  }
  return Array.isArray(currentItems) ? currentItems : [];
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

function escapeFilterValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function splitFilterOrTerms(rawValue) {
  return String(rawValue || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

function buildFieldLikeClause(fields, rawValue, { allowCommaOr = true, exact = false } = {}) {
  const trimmed = String(rawValue || '').trim();
  if (!trimmed) return null;

  const terms = allowCommaOr ? splitFilterOrTerms(trimmed) : [trimmed];
  if (terms.length === 0) return null;

  const op = exact ? '=' : '~';
  const termClauses = terms.map((term) => {
    const escaped = escapeFilterValue(term);
    if (fields.length === 1) {
      return `${fields[0]} ${op} '${escaped}'`;
    }
    return `(${fields.map((f) => `${f} ${op} '${escaped}'`).join(' || ')})`;
  });

  return termClauses.length === 1 ? termClauses[0] : `(${termClauses.join(' || ')})`;
}

function normalizeSingleDateToken(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^\d{8}$/.test(s)) {
    return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
  }
  const sepMatch = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/.exec(s);
  if (sepMatch) {
    return `${sepMatch[1]}-${sepMatch[2].padStart(2, '0')}-${sepMatch[3].padStart(2, '0')}`;
  }
  return null;
}

function normalizeMonthTokenRange(raw) {
  const s = String(raw || '').trim();
  const match = /^(19\d{2}|20\d{2})-?(0[1-9]|1[0-2])$/.exec(s);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const lastDay = new Date(y, m, 0).getDate();
  const ym = `${match[1]}-${match[2]}`;
  return { start: `${ym}-01`, end: `${ym}-${String(lastDay).padStart(2, '0')}` };
}

/**
 * Parse date range expressions such as '20271101~20271131', '2027-11-01~2027-11-31',
 * '202711', '2027-11', or space-separated bounds into normalized 'YYYY-MM-DD [YYYY-MM-DD]'.
 */
export function normalizeDateRangeValue(rawDate) {
  const trimmed = String(rawDate || '').trim();
  if (!trimmed) return '';

  // Support single month token like 202711 or 2027-11
  const monthOnly = normalizeMonthTokenRange(trimmed);
  if (monthOnly) {
    return `${monthOnly.start} ${monthOnly.end}`;
  }

  // Support '20271101~20271131', '2027-11-01 ~ 2027-11-31', or space-separated 'start end'
  const tildeParts = trimmed.split(/\s*~\s*/).filter(Boolean);
  const parts = tildeParts.length >= 2 ? tildeParts : trimmed.split(/\s+/).filter(Boolean);

  if (parts.length === 1) {
    const single = normalizeSingleDateToken(parts[0]);
    if (single) {
      return tildeParts.length === 1 && /^\d{8}$/.test(parts[0])
        ? `${single} ${single}`
        : single;
    }
    return trimmed;
  }

  const start = normalizeSingleDateToken(parts[0]);
  const end = normalizeSingleDateToken(parts[1]);
  if (start && end) {
    return start <= end ? `${start} ${end}` : `${end} ${start}`;
  }
  return trimmed;
}

function getSpotlightDateSearchVariants(term) {
  const s = String(term || '').trim();
  const variants = [];
  const isoSingle = normalizeSingleDateToken(s);
  if (isoSingle && isoSingle !== s) {
    variants.push(isoSingle);
  }
  if (/^(19\d{2}|20\d{2})(0[1-9]|1[0-2])$/.test(s)) {
    variants.push(`${s.slice(0, 4)}-${s.slice(4, 6)}`);
  }
  if (/^\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(s)) {
    variants.push(`${s.slice(0, 2)}-${s.slice(2, 4)}-${s.slice(4, 6)}`);
  }
  return variants;
}

function buildSingleTermBranches(term, { exact = false } = {}) {
  const escaped = escapeFilterValue(term);
  const op = exact ? '=' : '~';
  const branches = [
    `memo ${op} '${escaped}'`,
    `kind ${op} '${escaped}'`,
    `method ${op} '${escaped}'`,
    `owner ${op} '${escaped}'`,
    `currency ${op} '${escaped}'`,
    `country ${op} '${escaped}'`,
    `date ${op} '${escaped}'`
  ];
  for (const dateVariant of getSpotlightDateSearchVariants(term)) {
    branches.push(`date ${op} '${escapeFilterValue(dateVariant)}'`);
  }
  const numericCandidate = term.replace(/,/g, '');
  if (/^-?\d+(\.\d+)?$/.test(numericCandidate)) {
    const num = Number(numericCandidate);
    if (Number.isFinite(num)) {
      branches.push(`price = ${num}`);
    }
  }
  return `(${branches.join(' || ')})`;
}

/**
 * Split Spotlight query into comma-separated OR groups.
 * In similar mode, spaces within a group split into AND terms; in equivalent (exact) mode,
 * spaces are preserved so multi-word phrases (e.g. '빵 - 빵') match as a single exact value.
 */
function parseQueryOrGroups(rawQuery, isExactSearch) {
  return String(rawQuery || '')
    .split(',')
    .map((group) => {
      const trimmedGroup = group.trim();
      if (!trimmedGroup) return [];
      return isExactSearch ? [trimmedGroup] : trimmedGroup.split(/\s+/).filter(Boolean);
    })
    .filter((terms) => terms.length > 0);
}

/**
 * Build PocketBase filter clauses from search filters.
 * Categorical filters always use exact equality ('equivalent'), while search queries ('query', 'memo')
 * honor `filters.searchMode` ('similar' contains vs 'equivalent' exact match).
 */
export function buildFilterClauses(filters = {}) {
  const filterClauses = [];
  const isExactSearch = filters.searchMode === 'equivalent' || filters.matchMode === 'equivalent';

  const currencyFilter = filters.currency || filters.country;
  const textFieldConfigs = [
    { fields: ['currency', 'country'], value: currencyFilter, allowCommaOr: true, exact: true },
    { fields: ['kind'], value: filters.kind, allowCommaOr: true, exact: true },
    { fields: ['method'], value: filters.method, allowCommaOr: true, exact: true },
    { fields: ['owner'], value: filters.owner, allowCommaOr: true, exact: true },
    { fields: ['memo'], value: filters.memo, allowCommaOr: false, exact: isExactSearch }
  ];

  for (const { fields, value, allowCommaOr, exact } of textFieldConfigs) {
    const clause = buildFieldLikeClause(fields, value, { allowCommaOr, exact });
    if (clause) {
      filterClauses.push(clause);
    }
  }

  // Date range (supports '2027-11-01 2027-11-30', '20271101~20271131', '202711', etc.)
  if (filters.date && String(filters.date).trim()) {
    const normalizedDate = normalizeDateRangeValue(filters.date);
    const dateParts = normalizedDate.split(/\s+/).filter(Boolean);
    if (dateParts.length === 1) {
      filterClauses.push(`date >= '${escapeFilterValue(dateParts[0])}'`);
    } else if (dateParts.length >= 2) {
      filterClauses.push(`date >= '${escapeFilterValue(dateParts[0])}' && date <= '${escapeFilterValue(dateParts[1])}'`);
    }
  }

  // Price range
  if (filters.price !== undefined && String(filters.price).trim() !== '') {
    const priceParts = String(filters.price).trim().split(/\s+/).map(p => p.replace(/,/g, ''));
    if (priceParts.length === 1 && !isNaN(Number(priceParts[0]))) {
      filterClauses.push(`price >= ${Number(priceParts[0])}`);
    } else if (priceParts.length >= 2) {
      const pMin = Number(priceParts[0]) || 0;
      const pMax = Number(priceParts[1]) || 999999999;
      filterClauses.push(`price >= ${pMin} && price <= ${pMax}`);
    }
  }

  // Free-text Spotlight query: comma splits OR keyword groups; spaces inside a group are AND terms in similar mode
  if (filters.query && String(filters.query).trim()) {
    const orGroups = parseQueryOrGroups(filters.query, isExactSearch);

    if (orGroups.length > 0) {
      const groupClauses = orGroups.map((terms) => {
        if (terms.length === 1) {
          return buildSingleTermBranches(terms[0], { exact: isExactSearch });
        }
        return `(${terms.map((t) => buildSingleTermBranches(t, { exact: isExactSearch })).join(' && ')})`;
      });

      if (groupClauses.length === 1) {
        const singleGroupTerms = orGroups[0];
        if (singleGroupTerms.length > 1) {
          singleGroupTerms.forEach((t) => filterClauses.push(buildSingleTermBranches(t, { exact: isExactSearch })));
        } else {
          filterClauses.push(groupClauses[0]);
        }
      } else {
        filterClauses.push(`(${groupClauses.join(' || ')})`);
      }
    }
  }

  return filterClauses;
}

const SPOTLIGHT_PREFIX_MAP = {
  분류: 'kind',
  kind: 'kind',
  k: 'kind',
  소유자: 'owner',
  owner: 'owner',
  o: 'owner',
  결제: 'method',
  결제수단: 'method',
  method: 'method',
  m: 'method',
  통화: 'currency',
  화폐: 'currency',
  currency: 'currency',
  country: 'currency',
  c: 'currency',
  메모: 'memo',
  memo: 'memo',
  날짜: 'date',
  date: 'date',
  d: 'date',
  금액: 'price',
  price: 'price',
  p: 'price'
};

/**
 * Parse macOS Spotlight-style prefix tokens and price bounds (>=N) out of a single search string.
 * Date ranges are chosen via the period picker UI rather than '~' syntax; single or comma-separated
 * dates (e.g. '20261121' or '20261121, 20261122') stay in `freeText` for universal matching.
 */
export function parseSpotlightSyntax(rawInput = '') {
  const input = String(rawInput || '').trim();
  const parsed = {};
  if (!input) return { filters: parsed, freeText: '' };

  const tokenRegex = /(?:[^\s"']+|"[^"]*"|'[^']*')+/g;
  const rawTokens = input.match(tokenRegex) || [];
  const remaining = [];

  for (const rawTok of rawTokens) {
    const cleanTok = rawTok.replace(/^,+|,+$/g, '');
    const colonIdx = rawTok.indexOf(':');
    if (colonIdx > 0) {
      const prefixKey = rawTok.slice(0, colonIdx).toLowerCase();
      const mappedField = SPOTLIGHT_PREFIX_MAP[prefixKey];
      const val = rawTok.slice(colonIdx + 1).replace(/^['"]|['"]$/g, '').replace(/^,+|,+$/g, '').trim();
      if (mappedField) {
        if (val) {
          if (mappedField === 'date') {
            const singleNorm = normalizeSingleDateToken(val);
            parsed.date = singleNorm ? `${singleNorm} ${singleNorm}` : val;
          } else if (mappedField === 'price') {
            const cleanPrice = val.replace(/,/g, '').trim();
            if (cleanPrice) parsed.price = cleanPrice;
          } else if (parsed[mappedField] && ['kind', 'method', 'owner', 'currency'].includes(mappedField)) {
            parsed[mappedField] = `${parsed[mappedField]}, ${val}`;
          } else {
            parsed[mappedField] = val;
          }
        }
        continue;
      }
    }

    const gteMatch = /^(?:>=|이상)(\d[\d,]*(?:\.\d+)?)$/.exec(cleanTok);
    if (gteMatch) {
      parsed.price = gteMatch[1].replace(/,/g, '');
      continue;
    }

    remaining.push(rawTok.replace(/^['"]|['"]$/g, ''));
  }

  const freeText = remaining
    .join(' ')
    .replace(/^\s*,+\s*|\s*,+\s*$/g, '')
    .trim();

  return {
    filters: parsed,
    freeText
  };
}

/**
 * Fast client-side item matcher mirroring `buildFilterClauses` for instant Spotlight live previews.
 */
export function matchesSpotlightItem(item, filters = {}) {
  if (!item || typeof item !== 'object') return false;

  const isExactSearch = filters.searchMode === 'equivalent' || filters.matchMode === 'equivalent';
  const includesCI = (fieldVal, query) =>
    String(fieldVal || '').toLowerCase().includes(String(query || '').toLowerCase());
  const equalsExact = (fieldVal, target) =>
    String(fieldVal || '').trim() === String(target || '').trim();

  const currencyFilter = filters.currency || filters.country;
  const categoricalChecks = [
    { raw: currencyFilter, getters: [(it) => it.currency, (it) => it.country], allowCommaOr: true, exact: true },
    { raw: filters.kind, getters: [(it) => it.kind], allowCommaOr: true, exact: true },
    { raw: filters.method, getters: [(it) => it.method], allowCommaOr: true, exact: true },
    { raw: filters.owner, getters: [(it) => it.owner], allowCommaOr: true, exact: true },
    { raw: filters.memo, getters: [(it) => it.memo], allowCommaOr: false, exact: isExactSearch }
  ];

  for (const { raw, getters, allowCommaOr, exact } of categoricalChecks) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const terms = allowCommaOr ? splitFilterOrTerms(trimmed) : [trimmed];
    if (terms.length === 0) continue;
    const matcher = exact ? equalsExact : includesCI;
    const anyTermMatches = terms.some((t) => getters.some((g) => matcher(g(item), t)));
    if (!anyTermMatches) return false;
  }

  if (filters.date && String(filters.date).trim()) {
    const normalizedDate = normalizeDateRangeValue(filters.date);
    const dateParts = normalizedDate.split(/\s+/).filter(Boolean);
    const itemDate = String(item.date || '');
    if (dateParts.length === 1) {
      if (itemDate < dateParts[0]) return false;
    } else if (dateParts.length >= 2) {
      if (itemDate < dateParts[0] || itemDate > dateParts[1]) return false;
    }
  }

  if (filters.price !== undefined && String(filters.price).trim() !== '') {
    const priceParts = String(filters.price).trim().split(/\s+/).map((p) => p.replace(/,/g, ''));
    const itemPrice = Number(item.price) || 0;
    if (priceParts.length === 1 && !isNaN(Number(priceParts[0]))) {
      if (itemPrice < Number(priceParts[0])) return false;
    } else if (priceParts.length >= 2) {
      const pMin = Number(priceParts[0]) || 0;
      const pMax = Number(priceParts[1]) || 999999999;
      if (itemPrice < pMin || itemPrice > pMax) return false;
    }
  }

  if (filters.query && String(filters.query).trim()) {
    const orGroups = parseQueryOrGroups(filters.query, isExactSearch);

    if (orGroups.length > 0) {
      const queryMatcher = isExactSearch ? equalsExact : includesCI;
      const matchesGroup = (terms) => terms.every((term) => {
        const textHit = [item.memo, item.kind, item.method, item.owner, item.currency, item.country, item.date]
          .some((v) => queryMatcher(v, term));
        const dateVariantHit = getSpotlightDateSearchVariants(term)
          .some((dv) => queryMatcher(item.date, dv));
        const numericCandidate = term.replace(/,/g, '');
        const numHit = /^-?\d+(\.\d+)?$/.test(numericCandidate) &&
          Number.isFinite(Number(numericCandidate)) &&
          Number(item.price) === Number(numericCandidate);
        return textHit || dateVariantHit || numHit;
      });
      if (!orGroups.some(matchesGroup)) return false;
    }
  }

  return true;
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

export function sanitizeOptionValue(value = '') {
  return String(value ?? '').replace(/\s+/g, '');
}

export const api = {
  baseUrl: '',
  // Database Export
  downloadDb() {
    exportDb();
  },
  // Item count check
  async getItemCount() {
    try {
      const res = await fetch(`${api.baseUrl}/api/collections/items/records?perPage=1`, { cache: 'no-store' });
      if (!res.ok) return 0;
      const data = await res.json();
      return data.totalItems || 0;
    } catch {
      return 0;
    }
  },
  // Reset / Clear Data
  async resetData(mode = 'clear_items') {
    const res = await fetch(`${api.baseUrl}/api/reset-data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `데이터 초기화 실패: ${res.statusText}`);
    }
    return data;
  },
  // Fetch a single page of items with backend filtering & sorting across the full database
  async getItemsPage(filters = {}, page = 1, perPage = 1000, sort = '-date,-id', signal = null) {
    const filterClauses = buildFilterClauses(filters);

    const params = new URLSearchParams({
      sort: sort || '-date,-id',
      page: String(page || 1),
      perPage: String(perPage || 1000)
    });

    if (filterClauses.length > 0) {
      params.append('filter', filterClauses.join(' && '));
    }

    const fetchOptions = signal ? { signal, cache: 'no-store' } : { cache: 'no-store' };
    const res = await fetch(`${api.baseUrl}/api/collections/items/records?${params.toString()}`, fetchOptions);
    if (!res.ok) throw new Error(`Failed to fetch items: ${res.statusText}`);
    const data = await res.json();

    return {
      items: data.items || [],
      page: data.page || page,
      perPage: data.perPage || perPage,
      totalItems: data.totalItems !== undefined ? data.totalItems : (data.items?.length || 0),
      totalPages: data.totalPages || 1
    };
  },
  // Stream or fetch all matching items across all pages
  async getItems(filters = {}, onProgress = null, signal = null) {
    let page = 1;
    const perPage = 1000;
    let allItems = [];
    let totalPages = 1;
    let totalItems = 0;

    if (onProgress) {
      onProgress({ loaded: 0, total: 0, percent: 0, page: 0, totalPages: 1, status: 'started' });
    }

    while (page <= totalPages) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const res = await this.getItemsPage(filters, page, perPage, '-date,-id', signal);
      allItems.push(...res.items);
      totalPages = res.totalPages;
      totalItems = res.totalItems;

      const percent = totalItems > 0 ? Math.min(100, Math.round((allItems.length / totalItems) * 100)) : 100;
      if (onProgress) {
        onProgress({
          loaded: allItems.length,
          total: totalItems,
          percent,
          page,
          totalPages,
          status: page >= totalPages ? 'completed' : 'loading'
        });
      }

      if (page >= totalPages) {
        break;
      }
      page++;
    }

    return allItems;
  },

  async getItem(id) {
    const res = await fetch(`${api.baseUrl}/api/collections/items/records/${id}`);
    if (!res.ok) throw new Error(`Failed to fetch item ${id}`);
    return res.json();
  },

  async addItem(item) {
    const currencyVal = item.currency || item.country || '';
    const payload = {
      currency: currencyVal,
      country: currencyVal,
      date: item.date || getTodayLocalDate(),
      kind: item.kind || '',
      method: item.method || '',
      owner: item.owner || '',
      price: parsePrice(item.price),
      memo: item.memo || ''
    };

    const res = await fetch(`${api.baseUrl}/api/collections/items/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || res.statusText);
    }
    return res.json();
  },

  async updateItem(id, item) {
    const currencyVal = item.currency || item.country || '';
    const payload = {
      currency: currencyVal,
      country: currencyVal,
      date: item.date || '',
      kind: item.kind || '',
      method: item.method || '',
      owner: item.owner || '',
      price: parsePrice(item.price),
      memo: item.memo || ''
    };

    const res = await fetch(`${api.baseUrl}/api/collections/items/records/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || res.statusText);
    }
    return res.json();
  },

  async deleteItem(id) {
    const res = await fetch(`${api.baseUrl}/api/collections/items/records/${id}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error(`Failed to delete item: ${res.statusText}`);
    return { success: true, id };
  },

  async addInstallment(data) {
    const currencyVal = data.currency || data.country || '';
    const payload = {
      currency: currencyVal,
      country: currencyVal,
      date: data.date || getTodayLocalDate(),
      kind: data.kind || '',
      method: data.method || '',
      owner: data.owner || '',
      totalPrice: data.totalPrice,
      ...(data.firstMonthPrice !== undefined ? { firstMonthPrice: data.firstMonthPrice } : {}),
      monthlyPrice: data.monthlyPrice,
      months: Number(data.months),
      memo: data.memo || '',
      ...(data.replaceItemId ? { replaceItemId: data.replaceItemId } : {})
    };

    const res = await fetch(`${api.baseUrl}/api/installments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(result.error || result.message || res.statusText);
    }
    return result;
  },

  async deleteInstallment({ id, groupId, scope = 'single', fromIndex }) {
    const res = await fetch(`${api.baseUrl}/api/installments/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, groupId, scope, fromIndex })
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(result.error || result.message || res.statusText);
    }
    return result;
  },

  // Options
  async getOptions() {
    const res = await fetch(`${api.baseUrl}/api/collections/options/records?sort=category,option&perPage=500`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Failed to fetch options: ${res.statusText}`);
    const data = await res.json();
    return data.items || [];
  },

  async addOption(category, option) {
    const sanitizedOption = sanitizeOptionValue(option);
    if (!sanitizedOption) {
      throw new Error('유효한 옵션 이름을 입력하세요.');
    }
    const res = await fetch(`${api.baseUrl}/api/collections/options/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: category.charAt(0).toUpperCase() + category.slice(1),
        option: sanitizedOption
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || res.statusText);
    }
    return res.json();
  },

  async deleteOption(id) {
    if (!id || id === 'NaN' || id === 'undefined') {
      throw new Error(`유효하지 않은 옵션 ID입니다 (${id}). 브라우저를 새로고침(Cmd+Shift+R)해 주세요.`);
    }
    const res = await fetch(`${api.baseUrl}/api/collections/options/records/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || res.statusText);
    }
    return { success: true, id };
  },

  // Legacy Data Migration
  async migrateDbFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/migrate-legacy', {
      method: 'POST',
      body: formData
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `마이그레이션 실패: ${res.statusText}`);
    }
    return data;
  },

  async migrateFromLegacyDb(path = './data/db.sqlite') {
    const res = await fetch('/api/migrate-legacy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `마이그레이션 실패: ${res.statusText}`);
    }
    return data;
  },

  async importLegacyData({ items = [], options = [] }) {
    const res = await fetch('/api/migrate-legacy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, options })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `데이터 가져오기 실패: ${res.statusText}`);
    }
    return data;
  },

  // Gemini AI Settings & Analysis
  async getAiSettings() {
    const res = await fetch(`${api.baseUrl}/api/ai/settings`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `AI 설정 조회 실패: ${res.statusText}`);
    }
    return data;
  },

  async saveAiSettings({ apiKey, clearApiKey = false, model, prompt } = {}) {
    const payload = { clearApiKey: Boolean(clearApiKey) };
    if (apiKey !== undefined) payload.apiKey = apiKey;
    if (model !== undefined) payload.model = model;
    if (prompt !== undefined) payload.prompt = prompt;

    const res = await fetch(`${api.baseUrl}/api/ai/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `AI 설정 저장 실패: ${res.statusText}`);
    }
    return data;
  },

  async testAiConnection({ apiKey, model } = {}) {
    const payload = {};
    if (apiKey !== undefined && String(apiKey).trim() !== '') {
      payload.apiKey = String(apiKey).trim();
    }
    if (model !== undefined && String(model).trim() !== '') {
      payload.model = String(model).trim();
    }

    const res = await fetch(`${api.baseUrl}/api/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || data.message || `AI 연결 테스트 실패: ${res.statusText}`);
      if (data.code) err.code = data.code;
      throw err;
    }
    return data;
  },

  async analyzeWithAi({ inputType = 'image', file = null, text = '' } = {}) {
    const formData = new FormData();
    formData.append('inputType', inputType);
    if (file) {
      formData.append('file', file);
      if (file.type) {
        formData.append('mimeType', file.type);
      }
      if (inputType === 'image' && typeof FileReader !== 'undefined') {
        try {
          const base64 = await fileToBase64(file);
          if (base64) {
            formData.append('imageBase64', base64);
          }
        } catch (_) {}
      }
    }
    if (text) {
      formData.append('text', text);
    }

    const res = await fetch(`${api.baseUrl}/api/ai/analyze`, {
      method: 'POST',
      body: formData
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || data.message || `AI 분석 실패: ${res.statusText}`);
      if (data.code) err.code = data.code;
      throw err;
    }
    return data;
  },

  // Realtime Server-Sent Events (SSE) synchronization across multiple devices
  subscribeRealtime(onMessage, onStatusChange = null, onCatchup = null) {
    if (typeof EventSource === 'undefined') {
      console.warn('[PocketBase SSE] EventSource not supported in this environment');
      return () => {};
    }

    let eventSource = null;
    let isDisposed = false;
    let hasConnectedBefore = false;
    let reconnectTimer = null;
    const subscriptions = ['items/*', 'options/*'];

    const clearReconnectTimer = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const scheduleReconnect = (delayMs = 2000) => {
      if (isDisposed || reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!isDisposed) {
          connect();
        }
      }, delayMs);
    };

    const handleEventData = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (onMessage) onMessage(data, e.type);
      } catch (err) {
        console.error('[PocketBase SSE] Event payload parse error:', err);
      }
    };

    const connect = () => {
      if (isDisposed) return;
      clearReconnectTimer();
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
        eventSource = null;
      }

      if (onStatusChange) onStatusChange('connecting');

      try {
        const es = new EventSource(`${api.baseUrl}/api/realtime`);
        eventSource = es;

        es.addEventListener('PB_CONNECT', async (e) => {
          if (isDisposed || eventSource !== es) return;
          try {
            const { clientId } = JSON.parse(e.data);
            const res = await fetch(`${api.baseUrl}/api/realtime`, {
              method: 'POST',
              cache: 'no-store',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientId,
                subscriptions
              })
            });

            if (!res.ok) {
              throw new Error(`Realtime subscription failed: ${res.statusText}`);
            }

            if (isDisposed || eventSource !== es) return;
            const isReconnect = hasConnectedBefore;
            hasConnectedBefore = true;
            console.log('[PocketBase SSE] Realtime multi-device sync connected!');
            if (onStatusChange) onStatusChange('connected');
            if (isReconnect && onCatchup) {
              onCatchup();
            }
          } catch (err) {
            if (isDisposed || eventSource !== es) return;
            console.warn('[PocketBase SSE] Subscription setup error, retrying...', err);
            try { es.close(); } catch (_) {}
            if (eventSource === es) {
              eventSource = null;
            }
            if (onStatusChange) onStatusChange('reconnecting');
            scheduleReconnect();
          }
        });

        // Listen for named collection events dispatched by PocketBase
        es.addEventListener('items/*', handleEventData);
        es.addEventListener('options/*', handleEventData);
        es.addEventListener('message', handleEventData);

        es.onerror = (err) => {
          if (isDisposed || eventSource !== es) return;
          console.warn('[PocketBase SSE] Connection error, reconnecting...', err);
          if (onStatusChange) onStatusChange('reconnecting');
          if (es.readyState === EventSource.CLOSED) {
            eventSource = null;
            scheduleReconnect();
          }
        };
      } catch (err) {
        console.warn('[PocketBase SSE] Failed to initialize EventSource:', err);
        if (onStatusChange) onStatusChange('disconnected');
        scheduleReconnect(3000);
      }
    };

    connect();

    // Catch-up synchronization when waking from mobile sleep, restoring from BFCache, or reconnecting to network
    const triggerCatchup = () => {
      if (isDisposed) return;
      if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
        connect();
      }
      if (onCatchup) {
        onCatchup();
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerCatchup();
      }
    };

    const handleOnline = () => {
      triggerCatchup();
    };

    const handlePageShow = (e) => {
      if (e?.persisted || (typeof document !== 'undefined' && document.visibilityState === 'visible')) {
        triggerCatchup();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('pageshow', handlePageShow);
    }

    return () => {
      isDisposed = true;
      clearReconnectTimer();
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
        eventSource = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('pageshow', handlePageShow);
      }
      if (onStatusChange) onStatusChange('disconnected');
    };
  }
};
