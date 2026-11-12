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
        symbol: symbol,
        total: 0
      });
    }
    const entry = map.get(key);
    entry.total += price;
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

/**
 * Format total amount of money into HTML tags with styling spans.
 */
export function formatCurrencyTotalsHtml(items = [], separator = ' · ') {
  const totals = computeCurrencyTotals(items);
  if (totals.length === 0) return '<span class="currency-total-item">0</span>';
  return totals
    .map(t => `<span class="currency-total-item">${t.formatted}</span>`)
    .join(`<span class="currency-total-sep">${separator}</span>`);
}

/**
 * Export items to CSV with UTF-8 BOM for Excel compatibility
 */
export function exportToCsv(items, filename = 'expenses.csv') {
  if (!items || items.length === 0) {
    alert('내보낼 지출 내역이 없습니다.');
    return;
  }

  const headers = ['날짜', '통화', '분류', '결제수단', '소유자', '금액', '메모'];
  const rows = items.map(item => [
    item.date || '',
    `"${String(item.currency || item.country || '').replace(/"/g, '""')}"`,
    `"${String(item.kind || '').replace(/"/g, '""')}"`,
    `"${String(item.method || '').replace(/"/g, '""')}"`,
    `"${String(item.owner || '').replace(/"/g, '""')}"`,
    Number(item.price) || 0,
    `"${String(item.memo || '').replace(/"/g, '""')}"`
  ]);

  const csvRows = [headers.join(','), ...rows.map(r => r.join(','))];
  const csvContent = '\uFEFF' + csvRows.join('\r\n');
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

export function buildFilterClauses(filters = {}) {
  const filterClauses = [];

  // Currency / Country (supports two space-separated words)
  const currencyFilter = filters.currency || filters.country;
  if (currencyFilter && currencyFilter.trim()) {
    const parts = currencyFilter.trim().split(/\s+/);
    const orClauses = parts.map(p => {
      const escaped = p.replace(/'/g, "\\'");
      return `(currency ~ '${escaped}' || country ~ '${escaped}')`;
    });
    filterClauses.push(`(${orClauses.join(' || ')})`);
  }

  // Kind (supports two space-separated words)
  if (filters.kind && filters.kind.trim()) {
    const parts = filters.kind.trim().split(/\s+/);
    const orClauses = parts.map(p => `kind ~ '${p.replace(/'/g, "\\'")}'`);
    filterClauses.push(`(${orClauses.join(' || ')})`);
  }

  // Method (supports two space-separated words)
  if (filters.method && filters.method.trim()) {
    const parts = filters.method.trim().split(/\s+/);
    const orClauses = parts.map(p => `method ~ '${p.replace(/'/g, "\\'")}'`);
    filterClauses.push(`(${orClauses.join(' || ')})`);
  }

  // Owner
  if (filters.owner && filters.owner.trim()) {
    filterClauses.push(`owner ~ '${filters.owner.trim().replace(/'/g, "\\'")}'`);
  }

  // Memo (supports two space-separated words)
  if (filters.memo && filters.memo.trim()) {
    const parts = filters.memo.trim().split(/\s+/);
    const orClauses = parts.map(p => `memo ~ '${p.replace(/'/g, "\\'")}'`);
    filterClauses.push(`(${orClauses.join(' || ')})`);
  }

  // Date range
  if (filters.date && filters.date.trim()) {
    const dateParts = filters.date.trim().split(/\s+/);
    if (dateParts.length === 1) {
      filterClauses.push(`date >= '${dateParts[0]}'`);
    } else if (dateParts.length >= 2) {
      filterClauses.push(`date >= '${dateParts[0]}' && date <= '${dateParts[1]}'`);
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

  return filterClauses;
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
      const res = await fetch(`${api.baseUrl}/api/collections/items/records?perPage=1`);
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

    const res = await fetch(`${api.baseUrl}/api/collections/items/records?${params.toString()}`, { signal });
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
      date: item.date || new Date().toISOString().split('T')[0],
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
      date: data.date || new Date().toISOString().split('T')[0],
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
    const res = await fetch(`${api.baseUrl}/api/collections/options/records?sort=category,option&perPage=500`);
    if (!res.ok) throw new Error(`Failed to fetch options: ${res.statusText}`);
    const data = await res.json();
    return data.items || [];
  },

  async addOption(category, option) {
    const res = await fetch(`${api.baseUrl}/api/collections/options/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: category.charAt(0).toUpperCase() + category.slice(1),
        option: option.trim()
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



  // Realtime Server-Sent Events (SSE) synchronization across multiple devices
  subscribeRealtime(onMessage, onStatusChange = null, onCatchup = null) {
    if (typeof EventSource === 'undefined') {
      console.warn('[PocketBase SSE] EventSource not supported in this environment');
      return () => {};
    }

    let eventSource = null;
    let isDisposed = false;
    const subscriptions = ['items/*', 'options/*'];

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
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
      }

      if (onStatusChange) onStatusChange('connecting');

      try {
        eventSource = new EventSource(`${api.baseUrl}/api/realtime`);

        eventSource.addEventListener('PB_CONNECT', async (e) => {
          if (isDisposed) return;
          try {
            const { clientId } = JSON.parse(e.data);
            const res = await fetch(`${api.baseUrl}/api/realtime`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                clientId,
                subscriptions
              })
            });

            if (!res.ok) {
              throw new Error(`Realtime subscription failed: ${res.statusText}`);
            }

            console.log('[PocketBase SSE] Realtime multi-device sync connected!');
            if (onStatusChange) onStatusChange('connected');
          } catch (err) {
            console.warn('[PocketBase SSE] Subscription setup error:', err);
            if (onStatusChange) onStatusChange('reconnecting');
          }
        });

        // Listen for named collection events dispatched by PocketBase
        eventSource.addEventListener('items/*', handleEventData);
        eventSource.addEventListener('options/*', handleEventData);
        eventSource.addEventListener('message', handleEventData);

        eventSource.onerror = (err) => {
          if (isDisposed) return;
          console.warn('[PocketBase SSE] Connection error, reconnecting...', err);
          if (onStatusChange) onStatusChange('reconnecting');
        };
      } catch (err) {
        console.warn('[PocketBase SSE] Failed to initialize EventSource:', err);
        if (onStatusChange) onStatusChange('disconnected');
      }
    };

    connect();

    // Catch-up synchronization when waking from mobile sleep or reconnecting to network
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !isDisposed) {
        if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
          connect();
        }
        if (onCatchup) {
          onCatchup();
        }
      }
    };

    const handleOnline = () => {
      if (!isDisposed) {
        if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
          connect();
        }
        if (onCatchup) {
          onCatchup();
        }
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
    }

    return () => {
      isDisposed = true;
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
        eventSource = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
      if (onStatusChange) onStatusChange('disconnected');
    };
  }
};
