/**
 * Multi-currency analytics, period analysis, daily category stacked series, and chart selection filters.
 */

import {
  formatCurrency,
  formatCurrencyTotals,
  getCurrencySymbol,
  isCancellationItem,
  resolveCurrencyGroupKey
} from './format.js';
import { normalizeItemDateKey } from './date.js';

export const STATS_COLOR_PALETTE = [
  '#3b82f6', // blue
  '#10b981', // emerald
  '#f59e0b', // amber
  '#ec4899', // pink
  '#8b5cf6', // purple
  '#06b6d4', // cyan
  '#f97316', // orange
  '#6366f1', // indigo
  '#14b8a6', // teal
  '#84cc16'  // lime
];

export function getStatsColorForIndex(index) {
  return STATS_COLOR_PALETTE[index % STATS_COLOR_PALETTE.length];
}

/**
 * Group items by normalized currency identity (matching computeCurrencyTotals).
 * Sorted by item count descending, then total amount descending.
 */
export function groupItemsByCurrency(items = []) {
  if (!Array.isArray(items) || items.length === 0) return [];

  const map = new Map();
  for (const item of items) {
    const { rawCurr, symbol, key } = resolveCurrencyGroupKey(item.currency || item.country || '');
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
  const list = Array.isArray(items) ? items : [];
  if (list.length === 0) return { total: 0, groups: [] };

  const total = list.reduce((acc, item) => acc + (Number(item.price) || 0), 0);
  const absTotal = list.reduce((acc, item) => acc + Math.abs(Number(item.price) || 0), 0);
  if (absTotal === 0) return { total: 0, groups: [] };

  const map = new Map();
  for (const item of list) {
    const name = item[key] || '미지정';
    const price = Number(item.price) || 0;
    if (!map.has(name)) {
      map.set(name, { amount: 0, absAmount: 0, items: [] });
    }
    const entry = map.get(name);
    entry.amount += price;
    entry.absAmount += Math.abs(price);
    entry.items.push(item);
  }

  const entries = Array.from(map.entries());
  const hasNegativeGroup = entries.some(([, d]) => d.amount < 0);
  const sumAbsGroups = entries.reduce((acc, [, d]) => acc + Math.abs(d.amount), 0);
  const useSignedTotal = !hasNegativeGroup && total > 0;
  const denominator = useSignedTotal ? total : (sumAbsGroups > 0 ? sumAbsGroups : absTotal);
  const groups = entries
    .map(([name, data]) => {
      const basis = useSignedTotal
        ? data.amount
        : (sumAbsGroups > 0 ? Math.abs(data.amount) : data.absAmount);
      const percent = denominator > 0 ? (basis / denominator) * 100 : 0;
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
  const dailyCancelledMap = new Map();
  const dailyCancelledKindsMap = new Map();

  for (const item of list) {
    const dateKey = normalizeItemDateKey(item?.date);
    const kindName = String(item?.kind || '').trim() || '미지정';
    const rawPrice = Number(item?.price) || 0;
    const isCancel = isCancellationItem(item);
    const positivePrice = isCancel ? 0 : Math.max(0, rawPrice);
    const cancelledMag = isCancel ? Math.abs(rawPrice) : 0;

    allDatesSet.add(dateKey);
    categoryTotals.set(kindName, (categoryTotals.get(kindName) || 0) + positivePrice);

    if (allowedKindsSet && !allowedKindsSet.has(kindName)) {
      continue;
    }

    if (positivePrice > 0) {
      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, new Map());
      }
      const dayKinds = dailyMap.get(dateKey);
      dayKinds.set(kindName, (dayKinds.get(kindName) || 0) + positivePrice);
    }

    if (cancelledMag > 0) {
      dailyCancelledMap.set(dateKey, (dailyCancelledMap.get(dateKey) || 0) + cancelledMag);
      if (!dailyCancelledKindsMap.has(dateKey)) {
        dailyCancelledKindsMap.set(dateKey, new Map());
      }
      const cancelKinds = dailyCancelledKindsMap.get(dateKey);
      cancelKinds.set(kindName, (cancelKinds.get(kindName) || 0) + cancelledMag);
    }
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
    const cancelKinds = dailyCancelledKindsMap.get(dateStr) || new Map();
    const cancelledTotal = dailyCancelledMap.get(dateStr) || 0;
    let dayTotal = 0;
    const entries = [];
    for (const kind of categories) {
      const amount = dayKinds.get(kind) || 0;
      if (amount > 0) {
        dayTotal += amount;
        entries.push({ kind, amount });
      }
    }
    const cancelledEntries = [];
    for (const [kind, amount] of cancelKinds.entries()) {
      if (amount > 0) {
        cancelledEntries.push({ kind, amount });
      }
    }
    const dayPeak = Math.max(dayTotal, cancelledTotal);
    if (dayPeak > maxDayTotal) {
      maxDayTotal = dayPeak;
    }
    return {
      date: dateStr,
      shortLabel: formatShortDateLabel(dateStr),
      total: dayTotal,
      cancelledTotal,
      netTotal: dayTotal - cancelledTotal,
      entries,
      cancelledEntries
    };
  });

  const yMax = maxDayTotal > 0 ? computeNiceChartMax(maxDayTotal) : 0;
  const ticks = yMax > 0 ? [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax] : [0];

  let totalSpending = 0;
  let totalCancelled = 0;
  let activeDaysCount = 0;
  const days = rawDays.map((day) => {
    const hasActivity = day.total > 0 || day.cancelledTotal > 0;
    if (hasActivity) {
      totalSpending += day.total;
      totalCancelled += day.cancelledTotal;
      activeDaysCount += 1;
    }
    const heightPercentOfMax = yMax > 0 ? (day.total / yMax) * 100 : 0;
    const cancelledHeightPercent = yMax > 0 ? (day.cancelledTotal / yMax) * 100 : 0;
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
      cancelledTotal: day.cancelledTotal,
      netTotal: day.netTotal,
      heightPercent: heightPercentOfMax,
      cancelledHeightPercent,
      segments,
      cancelledEntries: day.cancelledEntries
    };
  });

  const totalAmount = totalSpending - totalCancelled;

  return {
    days,
    categories,
    activeKindFilter,
    activeKindFilters: allowedKindsSet ? Array.from(allowedKindsSet) : null,
    maxDayTotal,
    yMax,
    ticks,
    totalSpending,
    totalCancelled,
    totalAmount,
    activeDaysCount,
    isContinuousRange,
    singleMonthLabels
  };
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
