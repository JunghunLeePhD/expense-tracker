/**
 * Spotlight search syntax parsing, PocketBase filter clause building, and client-side matching.
 */

import { normalizeDateRangeValue, normalizeItemDateKey, normalizeSingleDateToken, stepIsoDate } from './date.js';
import { isCancellationItem, isConfirmedCancellation, isItemUnconfirmed } from './format.js';

export const SPOTLIGHT_FIELD_META = {
  query: { label: '검색', badgeCls: 'token-query' },
  currency: { label: '통화', badgeCls: 'token-currency' },
  kind: { label: '분류', badgeCls: 'token-kind' },
  method: { label: '결제', badgeCls: 'token-method' },
  owner: { label: '소유자', badgeCls: 'token-owner' },
  price: { label: '금액', badgeCls: 'token-price' },
  memo: { label: '메모', badgeCls: 'token-memo' },
  date: { label: '날짜', badgeCls: 'token-date' },
  cancelStatus: { label: '취소확인', badgeCls: 'token-cancel-status' }
};

export const PREFIX_CATEGORY_MAP = {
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
  c: 'currency'
};

export const SPOTLIGHT_PREFIX_MAP = {
  ...PREFIX_CATEGORY_MAP,
  country: 'currency',
  메모: 'memo',
  memo: 'memo',
  날짜: 'date',
  date: 'date',
  d: 'date',
  금액: 'price',
  price: 'price',
  p: 'price',
  취소: 'cancelStatus',
  취소확인: 'cancelStatus',
  확인: 'cancelStatus',
  cancel: 'cancelStatus',
  confirmed: 'cancelStatus'
};

export function normalizeCancelStatusValue(rawValue) {
  const s = String(rawValue || '').trim().toLowerCase();
  if (!s) return '';
  if (['confirmed', '확인', '확인완료', '완료', 'done', 'yes', 'true', 'y'].includes(s)) return 'confirmed';
  if (['unconfirmed', '미확인', '대기', 'pending', 'no', 'false', 'n'].includes(s)) return 'unconfirmed';
  if (['all', '전체', '취소', 'any'].includes(s)) return 'all';
  return '';
}

export function formatCancelStatusLabel(val) {
  const normalized = normalizeCancelStatusValue(val);
  if (normalized === 'confirmed') return '확인 완료';
  if (normalized === 'unconfirmed') return '미확인';
  if (normalized === 'all') return '취소 전체';
  return '';
}

/**
 * Normalize a price range string (e.g. '10,000 ~ 50,000', '~50000', '10000 50000', '10000')
 * into canonical 'min max' (sorted ascending) or 'min'.
 */
export function normalizePriceRangeValue(rawPrice) {
  const trimmed = String(rawPrice ?? '').trim();
  if (!trimmed) return '';

  const cleanNum = (token) => {
    const cleaned = String(token || '').replace(/,/g, '').trim();
    if (!cleaned) return null;
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  };

  if (trimmed.includes('~')) {
    const [rawLeft = '', rawRight = ''] = trimmed.split(/\s*~\s*/);
    const left = cleanNum(rawLeft);
    const right = cleanNum(rawRight);
    if (left !== null && right !== null) {
      const lo = Math.min(left, right);
      const hi = Math.max(left, right);
      return `${lo} ${hi}`;
    }
    if (left !== null) return String(left);
    if (right !== null) return `0 ${right}`;
    return trimmed;
  }

  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    const n = cleanNum(parts[0]);
    return n !== null ? String(n) : trimmed;
  }
  const left = cleanNum(parts[0]);
  const right = cleanNum(parts[1]);
  if (left !== null && right !== null) {
    const lo = Math.min(left, right);
    const hi = Math.max(left, right);
    return `${lo} ${hi}`;
  }
  return trimmed;
}

/**
 * Parse normalized or raw price filter text into `{ min, max }` numeric bounds.
 */
export function parsePriceRangeBounds(rawPrice) {
  const normalized = normalizePriceRangeValue(rawPrice);
  if (!normalized) return { min: null, max: null };

  const parts = normalized.split(/\s+/).filter(Boolean);
  const minVal = Number(parts[0].replace(/,/g, ''));
  if (!Number.isFinite(minVal)) return { min: null, max: null };

  if (parts.length === 1) {
    return { min: minVal, max: null };
  }
  const maxVal = Number(parts[1].replace(/,/g, ''));
  if (!Number.isFinite(maxVal)) {
    return { min: minVal, max: null };
  }
  return {
    min: Math.min(minVal, maxVal),
    max: Math.max(minVal, maxVal)
  };
}

/**
 * Format a price filter value for Spotlight tokens and active filter chips.
 */
export function formatPriceRangeLabel(rawPrice) {
  const { min, max } = parsePriceRangeBounds(rawPrice);
  if (min === null) return String(rawPrice ?? '').trim();
  if (max === null) return `${min.toLocaleString()} 이상`;
  return `${min.toLocaleString()} ~ ${max.toLocaleString()}`;
}

/**
 * Compute upper bound for the price range slider from currently loaded items.
 */
export function computePriceSliderMax(items = []) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  let maxAbs = 0;
  for (const it of items) {
    const val = Math.abs(Number(it?.price) || 0);
    if (Number.isFinite(val) && val > maxAbs) {
      maxAbs = val;
    }
  }
  return maxAbs;
}

/**
 * Compute a clean slider step size based on the current upper bound.
 */
export function computePriceSliderStep(maxVal = 0) {
  const m = Number(maxVal) || 0;
  if (m <= 100) return 1;
  if (m <= 1000) return 10;
  if (m <= 10000) return 100;
  if (m <= 100000) return 500;
  if (m <= 1000000) return 1000;
  return 5000;
}

/**
 * Snap a dragged slider value to `step` while always allowing exact `0` and `maxVal`.
 */
export function snapPriceSliderValue(rawVal, maxVal = 0, step = 1) {
  const max = Math.max(0, Number(maxVal) || 0);
  const raw = Number(rawVal);
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (raw >= max) return max;
  const s = Math.max(1, Number(step) || 1);
  return Math.min(max, Math.round(raw / s) * s);
}

export function escapeFilterValue(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export function splitFilterOrTerms(rawValue) {
  return String(rawValue || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Toggle an option value inside a comma-separated multi-select filter string.
 */
export function toggleMultiFilterValue(rawValue, optionValue) {
  const current = splitFilterOrTerms(rawValue);
  const target = String(optionValue || '').trim();
  if (!target) return current.join(', ');
  if (current.includes(target)) {
    return current.filter((v) => v !== target).join(', ');
  }
  return [...current, target].join(', ');
}

export function buildFieldLikeClause(fields, rawValue, { allowCommaOr = true, exact = false } = {}) {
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

export function getSpotlightDateSearchVariants(term) {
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

export function buildSingleTermBranches(term, { exact = false } = {}) {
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
export function parseQueryOrGroups(rawQuery, isExactSearch) {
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

  if (filters.date && String(filters.date).trim()) {
    const normalizedDate = normalizeDateRangeValue(filters.date);
    const dateParts = normalizedDate.split(/\s+/).filter(Boolean);
    if (dateParts.length === 1) {
      filterClauses.push(`date >= '${escapeFilterValue(dateParts[0])}'`);
    } else if (dateParts.length >= 2) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(dateParts[1])) {
        const nextDay = stepIsoDate(dateParts[1], 1);
        filterClauses.push(`date >= '${escapeFilterValue(dateParts[0])}' && date < '${escapeFilterValue(nextDay)}'`);
      } else {
        filterClauses.push(`date >= '${escapeFilterValue(dateParts[0])}' && date <= '${escapeFilterValue(dateParts[1])}'`);
      }
    }
  }

  if (filters.price !== undefined && String(filters.price).trim() !== '') {
    const { min: pMin, max: pMax } = parsePriceRangeBounds(filters.price);
    if (pMin !== null && pMax === null) {
      filterClauses.push(`price >= ${pMin}`);
    } else if (pMin !== null && pMax !== null) {
      filterClauses.push(`price >= ${pMin} && price <= ${pMax}`);
    }
  }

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

  const cancelStatus = normalizeCancelStatusValue(filters.cancelStatus);
  if (cancelStatus === 'confirmed') {
    filterClauses.push('((is_cancellation = true || price < 0) && is_cancellation_confirmed = true)');
  } else if (cancelStatus === 'unconfirmed') {
    filterClauses.push('(((is_cancellation = true || price < 0) && is_cancellation_confirmed != true) || (is_cancellation != true && price >= 0 && is_unconfirmed = true))');
  } else if (cancelStatus === 'all') {
    filterClauses.push('(is_cancellation = true || price < 0)');
  }

  return filterClauses;
}

/**
 * Parse macOS Spotlight-style prefix tokens and price bounds (>=N) out of a single search string.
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
            const normPrice = normalizePriceRangeValue(val);
            if (normPrice) parsed.price = normPrice;
          } else if (mappedField === 'cancelStatus') {
            const normStatus = normalizeCancelStatusValue(val);
            if (normStatus) parsed.cancelStatus = normStatus;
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
    const rawItemDate = String(item.date || '').trim();
    const itemDate = rawItemDate ? normalizeItemDateKey(rawItemDate) : '';
    if (dateParts.length === 1) {
      if (itemDate < dateParts[0]) return false;
    } else if (dateParts.length >= 2) {
      if (itemDate < dateParts[0] || itemDate > dateParts[1]) return false;
    }
  }

  if (filters.price !== undefined && String(filters.price).trim() !== '') {
    const { min: pMin, max: pMax } = parsePriceRangeBounds(filters.price);
    const itemPrice = Number(item.price) || 0;
    if (pMin !== null && pMax === null) {
      if (itemPrice < pMin) return false;
    } else if (pMin !== null && pMax !== null) {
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

  const cancelStatus = normalizeCancelStatusValue(filters.cancelStatus);
  if (cancelStatus) {
    if (cancelStatus === 'unconfirmed') {
      if (!isItemUnconfirmed(item)) return false;
    } else {
      if (!isCancellationItem(item)) return false;
      const isConfirmed = isConfirmedCancellation(item);
      if (cancelStatus === 'confirmed' && !isConfirmed) return false;
    }
  }

  return true;
}

/**
 * Renders the horizontal active-filter-chips bar HTML shared by the main view and Spotlight dialog.
 */
export function renderActiveChipsBarHtml(chips = [], clearBtnId = 'btn-mobile-clear-all-chips', escapeFn = (v) => String(v ?? '')) {
  if (!Array.isArray(chips) || chips.length === 0) return '';
  return `
    ${chips.map((c) => `
      <span class="active-filter-chip" data-field="${c.key}">
        <span class="chip-label">${c.label}: <strong>${escapeFn(c.val)}</strong></span>
        <button type="button" class="btn-chip-remove" data-type="${c.key}" title="필터 삭제">&times;</button>
      </span>
    `).join('')}
    <button type="button" class="btn-clear-all-chips" id="${clearBtnId}">초기화</button>
  `;
}

/**
 * Counts items whose absolute price falls within [minVal, maxVal] (inclusive).
 */
export function countItemsInPriceRange(items = [], minVal = null, maxVal = null) {
  if (!Array.isArray(items) || items.length === 0) return 0;
  let lo = minVal !== null && minVal !== '' && Number.isFinite(Number(minVal)) ? Number(minVal) : null;
  let hi = maxVal !== null && maxVal !== '' && Number.isFinite(Number(maxVal)) ? Number(maxVal) : null;
  if (lo !== null && hi !== null && lo > hi) {
    [lo, hi] = [hi, lo];
  }
  let count = 0;
  for (const item of items) {
    const absPrice = Math.abs(Number(item?.price));
    if (!Number.isFinite(absPrice)) continue;
    if ((lo === null || absPrice >= lo) && (hi === null || absPrice <= hi)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Counts items whose normalized YYYY-MM-DD date falls within [startDate, endDate] (inclusive).
 */
export function countItemsInDateRange(items = [], startDate = '', endDate = '') {
  if (!Array.isArray(items) || items.length === 0) return 0;
  const start = normalizeItemDateKey(startDate);
  const end = normalizeItemDateKey(endDate);
  if (!start && !end) return 0;
  const [lo, hi] = start && end
    ? (start <= end ? [start, end] : [end, start])
    : [start || end, start || end];
  let count = 0;
  for (const item of items) {
    const d = normalizeItemDateKey(item?.date);
    if (d && d >= lo && d <= hi) {
      count += 1;
    }
  }
  return count;
}
