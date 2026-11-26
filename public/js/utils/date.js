/**
 * Timezone-safe date calculation, parsing, calendar grid, and Korean weekday formatting utilities.
 */

const KOREAN_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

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

/**
 * Return today's date in the user's local timezone as "YYYY-MM-DD"
 */
export function getTodayLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Step an ISO YYYY-MM-DD date string (or local today when empty/invalid) by deltaDays.
 */
export function stepIsoDate(rawDateStr, deltaDays, now = new Date()) {
  const step = Number(deltaDays) || 0;
  const raw = String(rawDateStr || '').trim();
  let targetDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    targetDate = new Date(y, m - 1, d + step);
  } else {
    targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + step);
  }
  return getTodayLocalDate(targetDate);
}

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

export function getMonthRange(year, month) {
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return `${start} ${end}`;
}

export function stepYearMonth(year, month, delta) {
  let newMonth = Number(month) + Number(delta);
  let newYear = Number(year);
  while (newMonth < 1) {
    newMonth += 12;
    newYear -= 1;
  }
  while (newMonth > 12) {
    newMonth -= 12;
    newYear += 1;
  }
  return { year: newYear, month: newMonth };
}

export function getPreviousMonth(year, month) {
  return stepYearMonth(year, month, -1);
}

/**
 * Return date range string for the current month: "YYYY-MM-01 YYYY-MM-lastDay"
 */
export function getCurrentMonthRange(now = new Date()) {
  return getMonthRange(now.getFullYear(), now.getMonth() + 1);
}

/**
 * Normalize an item date value to YYYY-MM-DD (or trimmed string / '미지정').
 */
export function normalizeItemDateKey(dateVal = '') {
  const raw = String(dateVal || '').trim();
  if (!raw) return '미지정';
  return /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : raw;
}

export function normalizeSingleDateToken(raw) {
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

export function normalizeMonthTokenRange(raw) {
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

  const monthOnly = normalizeMonthTokenRange(trimmed);
  if (monthOnly) {
    return `${monthOnly.start} ${monthOnly.end}`;
  }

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

/**
 * Build day cells (including leading/trailing adjacent-month days) for a calendar month grid.
 */
export function buildCalendarMonthCells(year, month) {
  const firstDow = new Date(year, month - 1, 1).getDay(); // 0=Sun..6=Sat
  const daysInMonth = new Date(year, month, 0).getDate();
  const prevMonthLastDay = new Date(year, month - 1, 0).getDate();

  const { year: prevYear, month: prevMonth } = stepYearMonth(year, month, -1);
  const { year: nextYear, month: nextMonth } = stepYearMonth(year, month, 1);

  const toIso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const cells = [];

  for (let i = firstDow - 1; i >= 0; i -= 1) {
    const d = prevMonthLastDay - i;
    cells.push({ iso: toIso(prevYear, prevMonth, d), dayNum: d, isOtherMonth: true });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    cells.push({ iso: toIso(year, month, d), dayNum: d, isOtherMonth: false });
  }
  const trailing = (7 - (cells.length % 7)) % 7;
  for (let d = 1; d <= trailing; d += 1) {
    cells.push({ iso: toIso(nextYear, nextMonth, d), dayNum: d, isOtherMonth: true });
  }

  return cells;
}
