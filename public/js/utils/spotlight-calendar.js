/**
 * Pure Spotlight calendar grid HTML renderers extracted from <expense-search>.
 */

import { buildCalendarMonthCells, getTodayLocalDate } from './date.js';

export function renderSpotlightMonthGridHtml(calYear, calMonth, now = new Date()) {
  const curY = now.getFullYear();
  const curM = now.getMonth() + 1;
  return Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const isActive = calMonth === m;
    const isCurrent = calYear === curY && m === curM;
    const cls = ['btn-picker-month', isActive ? 'active' : '', isCurrent ? 'is-current-month' : ''].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-cal-month="${m}">${m}월</button>`;
  }).join('');
}

export function renderSpotlightDayGridHtml(calYear, calMonth, { draftStartDate = '', draftEndDate = '', now = new Date() } = {}) {
  const todayIso = getTodayLocalDate(now);
  const cells = buildCalendarMonthCells(calYear, calMonth);

  const s = draftStartDate;
  const e = draftEndDate;
  const rangeMin = s && e ? (s <= e ? s : e) : '';
  const rangeMax = s && e ? (s <= e ? e : s) : '';

  return cells.map((c) => {
    const isStartOrEnd = c.iso === s || c.iso === e;
    const isInRange = Boolean(rangeMin && rangeMax && c.iso > rangeMin && c.iso < rangeMax);
    const isToday = c.iso === todayIso;
    const cls = [
      'btn-picker-day',
      c.isOtherMonth ? 'is-other-month' : '',
      isToday ? 'is-today' : '',
      isInRange ? 'is-in-range' : '',
      isStartOrEnd ? 'active' : ''
    ].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-iso-date="${c.iso}">${c.dayNum}</button>`;
  }).join('');
}
