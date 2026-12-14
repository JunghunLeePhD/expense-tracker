/**
 * Multi-currency analytics, period analysis, daily category stacked series, and chart selection filters.
 */

import {
  formatCurrency,
  formatCurrencyTotals,
  getCurrencySymbol,
  resolveCurrencyGroupKey,
  resolveItemCurrency
} from './format.js';
import {
  buildConnectedItemLookup,
  getEffectiveItemPrice,
  isCancellationItem,
  isItemUnconfirmed,
  parseLinkedItemIds
} from './cancellation.js';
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
    const { rawCurr, symbol, key } = resolveCurrencyGroupKey(resolveItemCurrency(item));
    const price = getEffectiveItemPrice(item);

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
  if (!Array.isArray(items) || items.length === 0) return { total: 0, groups: [] };

  const total = items.reduce((acc, item) => acc + getEffectiveItemPrice(item), 0);

  const map = new Map();
  for (const item of items) {
    const name = item[key] || '미지정';
    const price = getEffectiveItemPrice(item);
    if (!map.has(name)) {
      map.set(name, { amount: 0, items: [] });
    }
    const entry = map.get(name);
    entry.amount += price;
    entry.items.push(item);
  }

  const groups = Array.from(map.entries())
    .map(([name, data]) => {
      const percent = total !== 0 ? (data.amount / total) * 100 : 0;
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

  const isNeg = num < 0;
  const abs = Math.abs(num);
  const sign = isNeg ? '-' : '';

  if (symbol === '₩' && abs >= 10000 && abs % 1000 === 0) {
    const man = Number((abs / 10000).toFixed(2));
    return `${sign}${symbol}${man}만`;
  }
  if (symbol !== '₩' && abs >= 1000 && abs % 100 === 0) {
    const k = Number((abs / 1000).toFixed(2));
    return `${sign}${symbol}${k}k`;
  }
  return formatCurrency(num, currencyOrCountry);
}

/**
 * Partition items into positive expenses and cancellations, allocating linked cancellation amounts
 * onto their original expense dates/categories and unlinked/overflow amounts below the baseline.
 */
export function allocateDailySeriesBuckets(items = [], allowedKindsSet = null, lookup = buildConnectedItemLookup(items)) {
  const list = Array.isArray(items) ? items : [];
  const { itemById, connectedMap } = lookup;
  const categoryTotals = new Map();
  const allDatesSet = new Set();
  const dailyPosMap = new Map();
  const dailyNegMap = new Map();
  const dailyNetMap = new Map();

  const ensurePosEntry = (dateKey, kindName) => {
    if (!dailyPosMap.has(dateKey)) dailyPosMap.set(dateKey, new Map());
    const dayKinds = dailyPosMap.get(dateKey);
    if (!dayKinds.has(kindName)) {
      dayKinds.set(kindName, { grossPositive: 0, confirmedHatched: 0, unconfirmedHatched: 0 });
    }
    return dayKinds.get(kindName);
  };

  const ensureNegEntry = (dateKey, kindName) => {
    if (!dailyNegMap.has(dateKey)) dailyNegMap.set(dateKey, new Map());
    const dayKinds = dailyNegMap.get(dateKey);
    if (!dayKinds.has(kindName)) {
      dayKinds.set(kindName, { confirmedSolid: 0, unconfirmedDashed: 0, unconfirmedHatched: 0 });
    }
    return dayKinds.get(kindName);
  };

  const addDayNet = (dateKey, delta) => {
    dailyNetMap.set(dateKey, (dailyNetMap.get(dateKey) || 0) + delta);
  };

  const normalItems = [];
  const cancelItems = [];
  const remainingCapacityById = new Map();

  for (const item of list) {
    const rawPrice = Number(item?.price) || 0;
    if (isCancellationItem(item)) {
      if (Math.abs(rawPrice) > 0) {
        cancelItems.push(item);
      }
    } else if (rawPrice > 0 && !isItemUnconfirmed(item)) {
      normalItems.push(item);
      if (item?.id) {
        remainingCapacityById.set(String(item.id).trim(), rawPrice);
      }
    }
  }

  for (const item of normalItems) {
    const dateKey = normalizeItemDateKey(item?.date);
    const kindName = String(item?.kind || '').trim() || '미지정';
    const price = Number(item?.price) || 0;

    allDatesSet.add(dateKey);
    categoryTotals.set(kindName, (categoryTotals.get(kindName) || 0) + price);

    if (allowedKindsSet && !allowedKindsSet.has(kindName)) {
      continue;
    }

    const posEntry = ensurePosEntry(dateKey, kindName);
    posEntry.grossPositive += price;
    addDayNet(dateKey, price);
  }

  let hasCancellationVisuals = false;
  for (const item of cancelItems) {
    const cancelDateKey = normalizeItemDateKey(item?.date);
    const cancelKindName = String(item?.kind || '').trim() || '미지정';
    const absPrice = Math.abs(Number(item?.price) || 0);
    const isConfirmed = Boolean(item?.is_cancellation_confirmed);

    allDatesSet.add(cancelDateKey);
    if (!categoryTotals.has(cancelKindName)) {
      categoryTotals.set(cancelKindName, 0);
    }

    const cancelId = String(item?.id || '').trim();
    const linkedIds = cancelId ? (connectedMap.get(cancelId) || []) : parseLinkedItemIds(item?.linked_item_ids);
    const linkedNormals = linkedIds
      .map((lid) => itemById.get(lid))
      .filter((orig) => orig && !isCancellationItem(orig) && !isItemUnconfirmed(orig) && (Number(orig.price) || 0) > 0);

    if (linkedNormals.length > 0) {
      let remaining = absPrice;
      for (const orig of linkedNormals) {
        if (remaining <= 0) break;
        const origId = String(orig.id).trim();
        const cap = remainingCapacityById.get(origId) || 0;
        if (cap <= 0) continue;

        const applied = Math.min(remaining, cap);
        remainingCapacityById.set(origId, cap - applied);
        remaining -= applied;

        const origDateKey = normalizeItemDateKey(orig.date);
        const origKindName = String(orig.kind || '').trim() || '미지정';
        if (!allowedKindsSet || allowedKindsSet.has(origKindName)) {
          hasCancellationVisuals = true;
          const posEntry = ensurePosEntry(origDateKey, origKindName);
          if (isConfirmed) {
            posEntry.confirmedHatched += applied;
            addDayNet(origDateKey, -applied);
          } else {
            posEntry.unconfirmedHatched += applied;
          }
        }
      }

      if (remaining > 0 && (!allowedKindsSet || allowedKindsSet.has(cancelKindName))) {
        hasCancellationVisuals = true;
        const negEntry = ensureNegEntry(cancelDateKey, cancelKindName);
        if (isConfirmed) {
          negEntry.confirmedSolid += remaining;
          addDayNet(cancelDateKey, -remaining);
        } else {
          negEntry.unconfirmedHatched += remaining;
        }
      }
    } else if (!allowedKindsSet || allowedKindsSet.has(cancelKindName)) {
      hasCancellationVisuals = true;
      const negEntry = ensureNegEntry(cancelDateKey, cancelKindName);
      if (isConfirmed) {
        negEntry.confirmedSolid += absPrice;
        addDayNet(cancelDateKey, -absPrice);
      } else {
        negEntry.unconfirmedDashed += absPrice;
      }
    }
  }

  return {
    categoryTotals,
    allDatesSet,
    dailyPosMap,
    dailyNegMap,
    dailyNetMap,
    hasCancellationVisuals
  };
}

/**
 * Order categories by explicit `categoryOrder` first, then remaining categories by total descending.
 */
export function resolveOrderedChartCategories(categoryTotals, categoryOrder = null) {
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
  return [...orderedCategories, ...remainingCategories];
}

/**
 * Build chronological chart timeline (filling continuous ranges <= 45 days) and date label formatter.
 */
export function buildChartTimeline(allDatesSet, dateFilter = '') {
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

  return { timelineDates, isContinuousRange, singleMonthLabels, formatShortDateLabel };
}

/**
 * Aggregate per-day positive/negative category entries and track maximum positive/negative day totals.
 */
export function aggregateRawChartDays(timelineDates, categories, dailyPosMap, dailyNegMap, dailyNetMap, formatShortDateLabel) {
  let maxPositiveDayTotal = 0;
  let maxNegativeDayTotal = 0;
  const rawDays = timelineDates.map((dateStr) => {
    const dayPosKinds = dailyPosMap.get(dateStr) || new Map();
    const dayNegKinds = dailyNegMap.get(dateStr) || new Map();
    const netTotal = dailyNetMap.get(dateStr) || 0;

    let positiveTotal = 0;
    const entries = [];
    for (const kind of categories) {
      const posData = dayPosKinds.get(kind);
      if (posData && posData.grossPositive > 0) {
        const gross = posData.grossPositive;
        const totalHatched = Math.min(gross, posData.confirmedHatched + posData.unconfirmedHatched);
        const confirmedHatched = Math.min(totalHatched, posData.confirmedHatched);
        const unconfirmedHatched = Math.max(0, totalHatched - confirmedHatched);
        const solidAmount = Math.max(0, gross - totalHatched);
        positiveTotal += gross;
        entries.push({
          kind,
          amount: gross,
          netAmount: gross - confirmedHatched,
          solidAmount,
          confirmedHatchedAmount: confirmedHatched,
          unconfirmedHatchedAmount: unconfirmedHatched
        });
      }
    }

    let negativeTotal = 0;
    const negEntries = [];
    for (const kind of categories) {
      const negData = dayNegKinds.get(kind);
      if (!negData) continue;
      if (negData.confirmedSolid > 0) {
        negativeTotal += negData.confirmedSolid;
        negEntries.push({
          kind,
          absAmount: negData.confirmedSolid,
          amount: -negData.confirmedSolid,
          variant: 'confirmed-solid',
          isConfirmed: true,
          isHatched: false,
          isDashed: false
        });
      }
      if (negData.unconfirmedHatched > 0) {
        negativeTotal += negData.unconfirmedHatched;
        negEntries.push({
          kind,
          absAmount: negData.unconfirmedHatched,
          amount: -negData.unconfirmedHatched,
          variant: 'unconfirmed-hatched-dashed',
          isConfirmed: false,
          isHatched: true,
          isDashed: true
        });
      }
      if (negData.unconfirmedDashed > 0) {
        negativeTotal += negData.unconfirmedDashed;
        negEntries.push({
          kind,
          absAmount: negData.unconfirmedDashed,
          amount: -negData.unconfirmedDashed,
          variant: 'unconfirmed-dashed',
          isConfirmed: false,
          isHatched: false,
          isDashed: true
        });
      }
    }

    if (positiveTotal > maxPositiveDayTotal) {
      maxPositiveDayTotal = positiveTotal;
    }
    if (negativeTotal > maxNegativeDayTotal) {
      maxNegativeDayTotal = negativeTotal;
    }

    return {
      date: dateStr,
      shortLabel: formatShortDateLabel(dateStr),
      netTotal,
      positiveTotal,
      negativeTotal,
      hasData: positiveTotal > 0 || negativeTotal > 0,
      entries,
      negEntries
    };
  });

  return { rawDays, maxPositiveDayTotal, maxNegativeDayTotal };
}

/**
 * Compute bidirectional Y-axis bounds, zero-baseline percentages, and tick positions.
 */
export function computeBidirectionalAxisLayout(maxPositiveDayTotal, maxNegativeDayTotal) {
  const yMax = maxPositiveDayTotal > 0 ? computeNiceChartMax(maxPositiveDayTotal) : 0;
  const yMin = maxNegativeDayTotal > 0 ? -computeNiceChartMax(maxNegativeDayTotal) : 0;
  const hasNegativeBars = yMin < 0;

  let positiveAreaPercent = 100;
  let negativeAreaPercent = 0;
  let zeroLineBottomPercent = 0;
  let ticks = [0];
  let tickEntries = [{ value: 0, bottomPercent: 0 }];

  if (!hasNegativeBars) {
    ticks = yMax > 0 ? [0, yMax * 0.25, yMax * 0.5, yMax * 0.75, yMax] : [0];
    tickEntries = yMax > 0
      ? ticks.map((v) => ({ value: v, bottomPercent: (v / yMax) * 100 }))
      : [{ value: 0, bottomPercent: 0 }];
  } else if (yMax > 0) {
    const span = yMax + Math.abs(yMin);
    positiveAreaPercent = (yMax / span) * 100;
    negativeAreaPercent = (Math.abs(yMin) / span) * 100;
    zeroLineBottomPercent = negativeAreaPercent;
    ticks = [yMin, yMin * 0.5, 0, yMax * 0.5, yMax];
    tickEntries = ticks.map((v) => ({ value: v, bottomPercent: ((v - yMin) / span) * 100 }));
  } else {
    const negAbs = Math.abs(yMin);
    positiveAreaPercent = 0;
    negativeAreaPercent = 100;
    zeroLineBottomPercent = 100;
    ticks = [yMin, yMin * 0.75, yMin * 0.5, yMin * 0.25, 0];
    tickEntries = ticks.map((v) => ({ value: v, bottomPercent: ((v - yMin) / negAbs) * 100 }));
  }

  return {
    yMax,
    yMin,
    hasNegativeBars,
    positiveAreaPercent,
    negativeAreaPercent,
    zeroLineBottomPercent,
    ticks,
    tickEntries
  };
}

/**
 * Project raw day buckets into render-ready bar heights and segment percentages.
 */
export function projectChartDayBars(rawDays, yMax, yMin) {
  let totalAmount = 0;
  let activeDaysCount = 0;
  const days = rawDays.map((day) => {
    totalAmount += day.netTotal;
    if (day.hasData) {
      activeDaysCount += 1;
    }
    const positiveHeightPercent = yMax > 0 ? (day.positiveTotal / yMax) * 100 : 0;
    const negativeHeightPercent = yMin < 0 ? (day.negativeTotal / Math.abs(yMin)) * 100 : 0;
    const segments = day.entries.map((entry) => ({
      kind: entry.kind,
      amount: entry.amount,
      netAmount: entry.netAmount,
      solidAmount: entry.solidAmount,
      confirmedHatchedAmount: entry.confirmedHatchedAmount,
      unconfirmedHatchedAmount: entry.unconfirmedHatchedAmount,
      solidPercent: entry.amount > 0 ? (entry.solidAmount / entry.amount) * 100 : 0,
      confirmedHatchedPercent: entry.amount > 0 ? (entry.confirmedHatchedAmount / entry.amount) * 100 : 0,
      unconfirmedHatchedPercent: entry.amount > 0 ? (entry.unconfirmedHatchedAmount / entry.amount) * 100 : 0,
      percentOfDay: day.positiveTotal > 0 ? Number(((entry.amount / day.positiveTotal) * 100).toFixed(1)) : 0,
      heightPercent: day.positiveTotal > 0 ? (entry.amount / day.positiveTotal) * 100 : 0
    }));
    const negativeSegments = day.negEntries.map((entry) => ({
      kind: entry.kind,
      amount: entry.amount,
      absAmount: entry.absAmount,
      variant: entry.variant,
      isConfirmed: entry.isConfirmed,
      isHatched: entry.isHatched,
      isDashed: entry.isDashed,
      heightPercent: day.negativeTotal > 0 ? (entry.absAmount / day.negativeTotal) * 100 : 0
    }));
    return {
      date: day.date,
      shortLabel: day.shortLabel,
      total: day.netTotal,
      positiveTotal: day.positiveTotal,
      negativeTotal: day.negativeTotal,
      hasData: day.hasData,
      heightPercent: positiveHeightPercent,
      positiveHeightPercent,
      negativeHeightPercent,
      segments,
      negativeSegments
    };
  });

  return { days, totalAmount, activeDaysCount };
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

  const buckets = allocateDailySeriesBuckets(list, allowedKindsSet);
  const categories = resolveOrderedChartCategories(buckets.categoryTotals, categoryOrder);
  const timeline = buildChartTimeline(buckets.allDatesSet, dateFilter);
  const { rawDays, maxPositiveDayTotal, maxNegativeDayTotal } = aggregateRawChartDays(
    timeline.timelineDates,
    categories,
    buckets.dailyPosMap,
    buckets.dailyNegMap,
    buckets.dailyNetMap,
    timeline.formatShortDateLabel
  );
  const axis = computeBidirectionalAxisLayout(maxPositiveDayTotal, maxNegativeDayTotal);
  const { days, totalAmount, activeDaysCount } = projectChartDayBars(rawDays, axis.yMax, axis.yMin);

  return {
    days,
    categories,
    activeKindFilter,
    activeKindFilters: allowedKindsSet ? Array.from(allowedKindsSet) : null,
    maxDayTotal: maxPositiveDayTotal,
    ...axis,
    totalAmount,
    activeDaysCount,
    isContinuousRange: timeline.isContinuousRange,
    singleMonthLabels: timeline.singleMonthLabels,
    hasCancellationVisuals: buckets.hasCancellationVisuals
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
 * Resolve the list of chart filter dates for a clicked bar date:
 * includes the clicked date itself plus any dates of cancellation items
 * linked to normal items on that date (optionally scoped by selectedKinds).
 */
export function resolveChartFilterDates(items = [], selectedDate = null, selectedKinds = null) {
  const normalizedTarget = normalizeItemDateKey(selectedDate);
  if (!normalizedTarget) return [];

  const list = Array.isArray(items) ? items : [];
  let allowedKindsSet = null;
  if (selectedKinds !== null && selectedKinds !== undefined) {
    allowedKindsSet = selectedKinds instanceof Set
      ? selectedKinds
      : new Set(Array.from(selectedKinds, (k) => String(k || '').trim() || '미지정'));
    if (allowedKindsSet.size === 0) {
      return [normalizedTarget];
    }
  }

  const { itemById, connectedMap } = buildConnectedItemLookup(list);
  const relatedDates = new Set();

  for (const item of list) {
    if (isCancellationItem(item)) continue;
    if (normalizeItemDateKey(item?.date) !== normalizedTarget) continue;
    if (allowedKindsSet) {
      const kindName = String(item?.kind || '').trim() || '미지정';
      if (!allowedKindsSet.has(kindName)) continue;
    }

    const itemId = String(item?.id || '').trim();
    const linkedIds = itemId ? (connectedMap.get(itemId) || []) : parseLinkedItemIds(item?.linked_item_ids);
    for (const lid of linkedIds) {
      const linked = itemById.get(lid);
      if (!linked || !isCancellationItem(linked)) continue;
      const cancelDate = normalizeItemDateKey(linked?.date);
      if (cancelDate && cancelDate !== normalizedTarget) {
        relatedDates.add(cancelDate);
      }
    }
  }

  return [normalizedTarget, ...Array.from(relatedDates).sort()];
}

/**
 * Filter items by an optional selected chart date (`YYYY-MM-DD`) or list/Set of dates.
 * When `selectedDate` is null, undefined, or blank, returns the input list unmodified.
 */
export function filterItemsByDate(items = [], selectedDate = null) {
  const list = Array.isArray(items) ? items : [];
  if (selectedDate === null || selectedDate === undefined) {
    return list;
  }

  const rawDates = Array.isArray(selectedDate) || selectedDate instanceof Set
    ? Array.from(selectedDate)
    : [selectedDate];
  const targetDates = new Set(
    rawDates
      .map((d) => normalizeItemDateKey(d))
      .filter(Boolean)
  );
  if (targetDates.size === 0) {
    return list;
  }

  return list.filter((item) => targetDates.has(normalizeItemDateKey(item?.date)));
}

/**
 * Filter items using both optional chart category selection and optional chart date selection.
 */
export function filterItemsByChartSelection(items = [], selectedKinds = null, selectedDate = null) {
  return filterItemsByDate(filterItemsByKinds(items, selectedKinds), selectedDate);
}
