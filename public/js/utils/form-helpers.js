/**
 * Shared DOM & form composition helpers used by Add and Edit expense dialogs and upload dropzones.
 */

import { detectMinusCancellationTrigger, escapeHtml, formatCurrency, formatNumberWithCommas, formatShortId, getCurrencySymbol, parseLinkedItemIds, parsePrice } from './format.js';
import { formatDateWithWeekday, getKoreanWeekday, getWeekdayIndex, stepIsoDate } from './date.js';
import { computeDefaultInstallmentSplit, computeInstallmentSchedule, formatInstallmentPreviewHtml } from './installment.js';

export function selectOptionValue(el, rawVal, fallbackList = null) {
  if (!el || !rawVal) return false;
  const target = String(rawVal).trim();
  if (!target) return false;
  const lower = target.toLowerCase();

  if ('options' in el) {
    const options = Array.from(el.options || []);
    const exact = options.find((opt) => opt.value === target);
    if (exact) {
      el.value = exact.value;
      return true;
    }
    const ci = options.find((opt) => opt.value.toLowerCase() === lower);
    if (ci) {
      el.value = ci.value;
      return true;
    }
    return false;
  }

  const list = Array.isArray(fallbackList) ? fallbackList : [];
  const exactItem = list.find((opt) => opt === target);
  if (exactItem !== undefined) {
    el.value = exactItem;
    return true;
  }
  const ciItem = list.find((opt) => String(opt).toLowerCase() === lower);
  if (ciItem !== undefined) {
    el.value = ciItem;
    return true;
  }
  return false;
}

export function formatCurrencyOptionLabel(opt) {
  const sym = getCurrencySymbol(opt).trim();
  if (sym && sym.toLowerCase() !== String(opt).trim().toLowerCase()) {
    return `${sym} ${opt}`;
  }
  return opt;
}

export function populateSelectElement(el, list, currentVal, { formatLabel = (v) => v, includeUnlisted = false } = {}) {
  if (!el) return;
  const items = Array.isArray(list) ? [...list] : [];

  if (!('options' in el)) {
    const prev = el.value;
    if (prev && !items.includes(prev)) {
      el.value = '';
    }
    return;
  }

  const val = currentVal !== undefined ? String(currentVal || '') : (el.value || '');
  if (includeUnlisted && val && !items.some((opt) => opt === val || String(opt).toLowerCase() === val.toLowerCase())) {
    items.push(val);
  }

  el.innerHTML = [
    '<option value="">선택하세요</option>',
    ...items.map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(formatLabel(opt))}</option>`)
  ].join('');

  if (val) {
    selectOptionValue(el, val);
  } else {
    el.value = '';
  }
}

export function syncCurrencySymbolBadge(symbolEl, currencyValue) {
  if (!symbolEl) return;
  const sym = getCurrencySymbol(currencyValue || '').trim();
  if (sym) {
    symbolEl.textContent = sym;
    symbolEl.style.display = 'inline-flex';
  } else {
    symbolEl.textContent = '';
    symbolEl.style.display = 'none';
  }
}

export function updatePriceEvaluationBadge(badgeEl, sum, currencyValue, { isCancellation = false } = {}) {
  if (!badgeEl) return;
  const numeric = Number(sum) || 0;
  if (numeric !== 0) {
    const signed = isCancellation ? -Math.abs(numeric) : numeric;
    badgeEl.textContent = `= ${formatCurrency(signed, currencyValue || '')}`;
    badgeEl.style.display = 'inline-flex';
  } else {
    badgeEl.textContent = '';
    badgeEl.style.display = 'none';
  }
}

export function syncWeekdayBadgeElement(badgeEl, dateValue) {
  if (!badgeEl) return;
  const raw = String(dateValue || '').trim();
  const label = getKoreanWeekday(raw, { long: true });
  const dayIdx = getWeekdayIndex(raw);
  if (!label) {
    badgeEl.textContent = '';
    badgeEl.style.display = 'none';
    badgeEl.classList?.remove?.('is-sat', 'is-sun');
    return;
  }
  badgeEl.textContent = label;
  badgeEl.style.display = 'inline-flex';
  badgeEl.classList?.toggle?.('is-sat', dayIdx === 6);
  badgeEl.classList?.toggle?.('is-sun', dayIdx === 0);
}

export function stepCyclicOption(currentVal, optionsList, delta) {
  const step = Number(delta) || 0;
  if (!step) return null;
  const list = Array.isArray(optionsList) ? optionsList : [];
  if (list.length === 0) return null;

  const current = String(currentVal || '').trim();
  const lower = current.toLowerCase();
  const idx = current
    ? list.findIndex((o) => o === current || String(o).toLowerCase() === lower)
    : -1;

  if (idx === -1) {
    return list[step > 0 ? 0 : list.length - 1];
  }
  const nextIdx = ((idx + step) % list.length + list.length) % list.length;
  return list[nextIdx];
}

export function renderInstallmentStep2SummaryHtml(data) {
  const totalNum = parsePrice(data.price);
  const metaParts = [formatDateWithWeekday(data.date), data.kind, data.method, data.owner]
    .filter(Boolean)
    .map((v) => escapeHtml(v));
  const memoHtml = data.memo ? `<div class="add-step2-summary-memo">${escapeHtml(data.memo)}</div>` : '';

  return `
    <div class="add-step2-summary-top">
      <span class="add-step2-summary-label">총 결제 금액</span>
      <strong class="add-step2-summary-price">${escapeHtml(formatCurrency(totalNum, data.currency))}</strong>
    </div>
    <div class="add-step2-summary-meta">${metaParts.join(' · ')}</div>
    ${memoHtml}
  `;
}

export function updateInstallmentPreviewElement(previewEl, { currency, totalRaw, monthsRaw, firstRaw, monthlyRaw, startDate, memo }) {
  if (!previewEl) return null;

  if (!totalRaw || !monthsRaw || !firstRaw || !monthlyRaw) {
    previewEl.classList.remove('is-error', 'is-valid');
    previewEl.textContent = '개월수를 입력하면 월 평균(내림)으로 자동 계산되며, 첫 달이 나머지 금액을 흡수합니다.';
    return null;
  }

  const res = computeInstallmentSchedule({
    totalPrice: totalRaw,
    firstMonthPrice: firstRaw,
    monthlyPrice: monthlyRaw,
    months: monthsRaw,
    startDate,
    memo
  });

  if (!res.valid) {
    previewEl.classList.remove('is-valid');
    previewEl.classList.add('is-error');
    previewEl.textContent = `⚠️ ${res.error}`;
    return res;
  }

  previewEl.classList.remove('is-error');
  previewEl.classList.add('is-valid');
  previewEl.innerHTML = formatInstallmentPreviewHtml(res, currency);
  return res;
}

export function bindFileDropzone(
  dropzoneEl,
  fileInputEl,
  { removeBtnEl = null, ignoreSelectors = [], isDisabled = () => false, onFile, onRemove } = {}
) {
  if (!dropzoneEl || !fileInputEl) return;

  dropzoneEl.addEventListener('click', (e) => {
    if (isDisabled()) return;
    if (removeBtnEl && e.target.closest(`#${removeBtnEl.id}`)) return;
    if (ignoreSelectors.some((sel) => e.target.closest(sel))) return;
    fileInputEl.click();
  });

  fileInputEl.addEventListener('change', () => {
    if (fileInputEl.files && fileInputEl.files.length > 0) {
      onFile?.(fileInputEl.files[0], false);
    }
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    dropzoneEl.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzoneEl.classList.add('drag-active');
    });
  });

  ['dragleave', 'dragend'].forEach((evt) => {
    dropzoneEl.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzoneEl.classList.remove('drag-active');
    });
  });

  dropzoneEl.addEventListener('drop', (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzoneEl.classList.remove('drag-active');
    if (isDisabled()) return;
    if (e.dataTransfer?.files?.length > 0) {
      onFile?.(e.dataTransfer.files[0], true);
    }
  });

  removeBtnEl?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!isDisabled()) {
      onRemove?.();
    }
  });
}

export function formatLinkedItemLabel(id, items = []) {
  const cleanId = String(id || '').trim();
  const shortId = `#${formatShortId(cleanId)}`;
  const matched = Array.isArray(items)
    ? items.find((item) => String(item?.id || '').trim() === cleanId)
    : null;
  if (!matched) {
    return shortId;
  }
  const priceText = formatCurrency(matched.price, matched.currency || matched.country || '');
  const summaryParts = [matched.date, matched.kind, priceText, matched.memo]
    .map((v) => String(v || '').trim())
    .filter(Boolean);
  return summaryParts.length > 0 ? `${shortId} · ${summaryParts.join(' · ')}` : shortId;
}

export function renderLinkedItemChipsHtml(linkedIds = [], items = [], { removable = true, clickable = false, emptyText = '' } = {}) {
  const normalizedIds = parseLinkedItemIds(linkedIds);
  if (normalizedIds.length === 0) {
    return emptyText ? `<span class="linked-items-empty">${escapeHtml(emptyText)}</span>` : '';
  }

  return normalizedIds.map((id) => {
    const escapedId = escapeHtml(id);
    const label = formatLinkedItemLabel(id, items);
    const escapedLabel = escapeHtml(label);
    const chipInner = clickable
      ? `<button type="button" class="linked-item-chip-btn" data-open-linked-id="${escapedId}" title="연결된 항목 보기 (${escapedId})">${escapedLabel}</button>`
      : `<span class="linked-item-chip-label" title="${escapedId}">${escapedLabel}</span>`;
    const removeBtn = removable
      ? `<button type="button" class="linked-item-chip-remove" data-remove-linked-id="${escapedId}" aria-label="연결 항목 제거 (${escapedId})" title="연결 해제">&times;</button>`
      : '';
    return `<span class="linked-item-chip" data-linked-id="${escapedId}">${chipInner}${removeBtn}</span>`;
  }).join('');
}

/**
 * Detect leading/trailing '-' or '+' in a price input and sync cancellation mode.
 */
export function applyMinusCancellationTrigger(inputEl, isCancellation, setCancellationMode) {
  if (!inputEl) return;
  const trigger = detectMinusCancellationTrigger(inputEl.value);
  if (trigger.cleanedValue !== inputEl.value) {
    inputEl.value = trigger.cleanedValue;
  }
  if (trigger.shouldEnableCancellation) {
    if (!isCancellation) setCancellationMode(true);
  } else if (trigger.shouldDisableCancellation) {
    if (isCancellation) setCancellationMode(false);
  }
}

/**
 * Sync cancellation toggle button active state, ARIA attributes, and tooltip title.
 */
export function syncCancellationToggleButton(btn, on, { onTitle, offTitle }) {
  if (!btn) return;
  btn.classList?.toggle?.('active', on);
  btn.setAttribute?.('aria-pressed', String(on));
  btn.setAttribute?.('aria-checked', String(on));
  btn.title = on ? onTitle : offTitle;
}

/**
 * Parse new linked item IDs from raw input, filter out `excludeId`, and merge with `currentIds`.
 * Returns null when no new IDs are parsed.
 */
export function mergeLinkedItemIds(currentIds = [], rawInput = '', excludeId = '') {
  const cleanExclude = String(excludeId || '').trim();
  const newIds = parseLinkedItemIds(rawInput).filter((id) => !cleanExclude || id !== cleanExclude);
  if (newIds.length === 0) return null;
  return parseLinkedItemIds([...currentIds, ...newIds]);
}

export function populateExpenseDropdowns(root, selectors, options = {}, selectedValues = null, { includeUnlisted = false } = {}) {
  const currList = options.currencies || options.countries || [];
  const currVal = selectedValues ? (selectedValues.currency || selectedValues.country || '') : undefined;
  populateSelectElement(root.querySelector(selectors.currency), currList, currVal, {
    formatLabel: formatCurrencyOptionLabel,
    includeUnlisted
  });
  populateSelectElement(
    root.querySelector(selectors.kind),
    options.kinds,
    selectedValues ? selectedValues.kind : undefined,
    { includeUnlisted }
  );
  populateSelectElement(
    root.querySelector(selectors.method),
    options.methods,
    selectedValues ? selectedValues.method : undefined,
    { includeUnlisted }
  );
  if (selectors.owner) {
    const ownerEl = root.querySelector(selectors.owner);
    if (ownerEl && 'options' in ownerEl) {
      populateSelectElement(ownerEl, options.owners, selectedValues ? selectedValues.owner : undefined, { includeUnlisted });
    } else if (ownerEl && selectedValues) {
      const ownerVal = String(selectedValues.owner || '').trim();
      if (!ownerVal) {
        ownerEl.value = '';
      } else if (!selectOptionValue(ownerEl, ownerVal, options.owners)) {
        ownerEl.value = ownerVal;
      }
    }
  }
}

export function stepDateInputValue(dateEl, deltaDays) {
  if (!dateEl || !Number(deltaDays)) return false;
  dateEl.value = stepIsoDate(dateEl.value, deltaDays);
  return true;
}

export function validateExpenseStep1Form(root, formSelector, requiredFields) {
  const form = root.querySelector(formSelector);
  if (form && typeof form.reportValidity === 'function' && !form.reportValidity()) {
    return false;
  }
  const firstEmpty = requiredFields.find(([, val]) => !val);
  if (firstEmpty) {
    root.querySelector(firstEmpty[0])?.focus?.();
    return false;
  }
  return true;
}

export function autofillInstallmentSplitInputs(totalRaw, monthsRaw, firstInput, monthlyInput) {
  if (!firstInput || !monthlyInput) return;
  const split = computeDefaultInstallmentSplit(totalRaw, monthsRaw);
  if (!split.valid) {
    firstInput.value = '';
    monthlyInput.value = '';
  } else {
    firstInput.value = formatNumberWithCommas(split.firstMonthPrice);
    monthlyInput.value = formatNumberWithCommas(split.monthlyPrice);
  }
}

export function syncRecalculatedInstallmentInput(targetInput, computeFn, totalRaw, monthsRaw, otherRaw) {
  if (!targetInput) return;
  const next = computeFn(totalRaw, monthsRaw, otherRaw);
  if (next !== null) targetInput.value = next;
}
