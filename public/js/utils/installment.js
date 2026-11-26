/**
 * Installment (할부) calculation, schedule validation, and presentation helpers.
 */

import { escapeHtml, formatCurrency, formatNumberWithCommas, parseStrictNumericInput } from './format.js';
import { addMonthsClamped, formatDateWithWeekday } from './date.js';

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
 * Compute formatted first-month price when the user edits the monthly amount.
 * Returns null when split is invalid or monthly input is non-numeric/negative.
 */
export function recalculateFirstMonthFromMonthly(totalRaw, monthsRaw, monthlyRaw) {
  const split = computeDefaultInstallmentSplit(totalRaw, monthsRaw);
  if (!split.valid) return null;
  const trimmed = String(monthlyRaw || '').trim();
  if (!trimmed) return '';
  const nMonthly = Number(trimmed.replace(/,/g, ''));
  if (!Number.isFinite(nMonthly) || nMonthly < 0) return null;
  const first = Math.round((split.totalPrice - nMonthly * (split.months - 1)) * 1000000) / 1000000;
  return formatNumberWithCommas(first);
}

/**
 * Compute formatted monthly price when the user edits the first-month amount.
 * Returns null when split is invalid or first-month input is non-numeric/negative.
 */
export function recalculateMonthlyFromFirstMonth(totalRaw, monthsRaw, firstRaw) {
  const split = computeDefaultInstallmentSplit(totalRaw, monthsRaw);
  if (!split.valid) return null;
  const trimmed = String(firstRaw || '').trim();
  if (!trimmed) return '';
  const nFirst = Number(trimmed.replace(/,/g, ''));
  if (!Number.isFinite(nFirst) || nFirst < 0) return null;
  const monthly = Math.max(0, Math.floor((split.totalPrice - nFirst) / (split.months - 1)));
  return formatNumberWithCommas(monthly);
}

export function formatInstallmentPreviewHtml(scheduleResult, currency) {
  const { firstMonthPrice, monthlyPrice, totalPrice, months, schedule } = scheduleResult;
  const firstDate = formatDateWithWeekday(schedule[0].date);
  const secondYm = schedule[1].date.slice(0, 7);
  const lastYm = schedule[months - 1].date.slice(0, 7);
  const rangeLabel = months === 2 ? secondYm : `${secondYm} ~ ${lastYm}`;

  return (
    `<span>1회차 (${firstDate}): <strong>${formatCurrency(firstMonthPrice, currency)}</strong></span>` +
    `<span class="preview-sep">·</span>` +
    `<span>2~${months}회차 (${rangeLabel}): <strong>${formatCurrency(monthlyPrice, currency)}</strong>/월</span>` +
    `<span class="preview-sep">·</span>` +
    `<span>총액 ${formatCurrency(totalPrice, currency)}</span>`
  );
}

export function getInstallmentViewInfo(item, curr) {
  const isInstallment = Boolean(item.installment_group && Number(item.installment_total) > 1);
  if (!isInstallment) {
    return { isInstallment: false, badgeHtml: '', displayMemo: item.memo || '' };
  }
  const idx = Number(item.installment_index) || 1;
  const total = Number(item.installment_total);
  const totalPriceLabel = item.installment_total_price
    ? formatCurrency(item.installment_total_price, curr)
    : '';
  const tooltip = `할부 ${idx}/${total}회차${totalPriceLabel ? ` · 총 결제액 ${totalPriceLabel}` : ''}`;
  const badgeHtml = `<span class="badge badge-installment" title="${escapeHtml(tooltip)}">할부 ${idx}/${total}</span>`;

  let cleanMemo = String(item.memo || '');
  const suffix = ` (${idx}/${total})`;
  if (cleanMemo === `할부${suffix}`) {
    cleanMemo = '';
  } else if (cleanMemo.endsWith(suffix)) {
    cleanMemo = cleanMemo.slice(0, -suffix.length).trim();
  }

  return { isInstallment: true, badgeHtml, displayMemo: cleanMemo };
}
