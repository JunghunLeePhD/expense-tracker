import { parsePrice, formatCurrency, computeDefaultInstallmentSplit, computeInstallmentSchedule, formatNumberWithCommas, formatInputElementWithCommas, getTodayLocalDate } from '../api.js';
import { store } from '../store.js';

/**
 * <expense-add>
 * Single-DOM responsive form for creating new expense items (including multi-month installments).
 * Subscribes to store for options and duplicate checking.
 */
export class ExpenseAdd extends HTMLElement {
  constructor() {
    super();
    this.options = { countries: [], kinds: [], methods: [], owners: [] };
    this.existingItems = [];
    this.isSubmitting = false;
    this.isInstallment = false;
    this.pendingAiInput = null;
    this._unsubs = [];
  }

  connectedCallback() {
    const today = getTodayLocalDate();

    this.innerHTML = `
      <form class="add-form-shell" id="add-form">
        <div class="mobile-sheet-header">
          <div class="sheet-drag-handle" aria-hidden="true"></div>
          <div class="sheet-header-row">
            <h3 class="sheet-title">💳 새 지출 추가</h3>
            <div class="sheet-header-actions">
              <button type="button" class="btn-ai-input-mobile-quick" id="btn-open-ai-input-mobile" title="AI 이미지/텍스트 입력">✨ AI입력</button>
              <button type="button" class="btn-sheet-close" id="btn-close-add-sheet" aria-label="닫기">&times;</button>
            </div>
          </div>
        </div>
        <div class="mobile-sheet-body">
          <div class="ai-prefill-banner" id="ai-prefill-banner" style="display: none;">
            <span class="ai-prefill-info" id="ai-prefill-info"></span>
            <button type="button" class="btn-clear-ai-prefill" id="btn-clear-ai-prefill">첨부 해제</button>
          </div>
          <div class="expense-form add-form">
            <div class="field-cell col-currency col-country">
              <label class="field-label" for="add-currency">통화</label>
              <select id="add-currency" required></select>
              <div class="mobile-chip-picker" id="add-chips-currency" data-select-id="add-currency"></div>
            </div>
            <div class="field-cell col-date">
              <div class="field-label-row">
                <label class="field-label" for="add-date">날짜</label>
                <div class="mobile-date-shortcuts">
                  <button type="button" class="btn-date-quick" data-date-offset="0">오늘</button>
                  <button type="button" class="btn-date-quick" data-date-offset="-1">어제</button>
                </div>
              </div>
              <input type="date" id="add-date" value="${today}" required />
            </div>
            <div class="field-cell col-kind">
              <label class="field-label" for="add-kind">분류</label>
              <select id="add-kind" required></select>
              <div class="mobile-chip-picker" id="add-chips-kind" data-select-id="add-kind"></div>
            </div>
            <div class="field-cell col-method">
              <label class="field-label" for="add-method">결제수단</label>
              <select id="add-method" required></select>
              <div class="mobile-chip-picker" id="add-chips-method" data-select-id="add-method"></div>
            </div>
            <div class="field-cell col-owner">
              <label class="field-label" for="add-owner">소유자</label>
              <select id="add-owner" required></select>
              <div class="mobile-chip-picker" id="add-chips-owner" data-select-id="add-owner"></div>
            </div>
            <div class="field-cell col-price">
              <div class="field-label-row">
                <label class="field-label" id="add-price-label" for="add-price">금액</label>
                <span class="add-price-eval-badge" id="add-price-eval-badge" style="display: none;"></span>
              </div>
              <input type="text" id="add-price" placeholder="금액 (예: 15,000 또는 10 20)" inputmode="decimal" required />
            </div>
            <div class="field-cell col-memo">
              <label class="field-label" for="add-memo">메모</label>
              <input type="text" id="add-memo" placeholder="상세 메모" />
            </div>
            <div class="field-cell col-actions">
              <div class="add-actions-group">
                <button type="button" class="btn-ai-input-trigger" id="btn-open-ai-input" title="영수증 이미지·텍스트로 AI 자동 입력">
                  ✨ AI입력
                </button>
                <button type="button" class="btn-installment-toggle" id="btn-toggle-installment" aria-pressed="false" title="할부 입력 모드 전환">
                  💳 할부
                </button>
                <button type="submit" class="btn-add-trigger" id="btn-add" title="추가 (Cmd+Enter)">
                  <svg class="icon" viewBox="0 0 64 64" fill="none" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="6" d="M32 48V10M18 24L32 10l14 14" />
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="6" d="M10 46v12h44V46" />
                  </svg>
                </button>
                <button type="button" class="btn-mobile-hide-drawer" id="btn-hide-add-drawer" title="입력창 접기">
                  ▲ 접기
                </button>
              </div>
            </div>
          </div>

          <!-- Expandable Installment Panel -->
          <div class="installment-panel" id="installment-panel" style="display: none;">
            <div class="installment-inputs-row">
              <div class="installment-field">
                <label class="installment-label" for="add-installment-months">개월수 (2~120)</label>
                <input type="number" id="add-installment-months" min="2" max="120" step="1" placeholder="예: 3" />
              </div>
              <div class="installment-field installment-first-field">
                <label class="installment-label" for="add-installment-first">첫 달 금액 (1회차)</label>
                <input type="text" id="add-installment-first" inputmode="decimal" placeholder="자동 계산 / 수정 가능" />
              </div>
              <div class="installment-field installment-monthly-field">
                <label class="installment-label" for="add-installment-monthly">나머지 달 금액 (2회차~)</label>
                <input type="text" id="add-installment-monthly" inputmode="decimal" placeholder="자동 계산 / 수정 가능" />
              </div>
            </div>
            <div class="installment-preview" id="installment-preview">
              총 금액과 개월수를 입력하면 월 평균(내림)으로 자동 계산되며, 첫 달이 나머지 금액을 흡수합니다.
            </div>
          </div>
        </div>
        <div class="mobile-sheet-footer">
          <button type="button" class="btn btn-secondary btn-sheet-cancel" id="btn-cancel-add-mobile">취소</button>
          <button type="submit" class="btn btn-add-submit-mobile" id="btn-add-mobile">항목 추가하기</button>
        </div>
      </form>
    `;

    // Subscribe to store for reactive options & existing items
    this._unsubs.push(
      store.subscribe('groupedOptions', (grouped) => {
        if (grouped) {
          this.options = grouped;
          this.renderDropdowns();
        }
      })
    );

    this._unsubs.push(
      store.subscribe('items', (items) => {
        this.existingItems = items || [];
      })
    );

    const form = this.querySelector('#add-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitItem();
    });

    const closeSheet = () => store.closeMobileSheets();
    this.querySelector('#btn-hide-add-drawer')?.addEventListener('click', closeSheet);
    this.querySelector('#btn-close-add-sheet')?.addEventListener('click', closeSheet);
    this.querySelector('#btn-cancel-add-mobile')?.addEventListener('click', closeSheet);

    // Mobile quick date shortcuts (오늘 / 어제)
    this.querySelectorAll('.btn-date-quick').forEach(btn => {
      btn.addEventListener('click', () => {
        const offset = Number(btn.dataset.dateOffset) || 0;
        const base = new Date();
        const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
        const dateEl = this.querySelector('#add-date');
        if (dateEl) {
          dateEl.value = getTodayLocalDate(target);
          this.syncDateQuickButtons();
          this.updateInstallmentPreview();
        }
      });
    });
    this.syncDateQuickButtons();

    // Mobile quick-tap chip pickers synced with underlying <select>
    this.addEventListener('click', (e) => {
      const chipBtn = e.target.closest('.mobile-option-chip');
      if (!chipBtn) return;
      const picker = chipBtn.closest('.mobile-chip-picker');
      const selectId = picker?.dataset.selectId;
      const selectEl = selectId ? this.querySelector(`#${selectId}`) : null;
      if (!selectEl) return;

      selectEl.value = chipBtn.dataset.value;
      this.syncChipPickerSelection(selectId);
      selectEl.dispatchEvent(new Event('change', { bubbles: true }));
    });

    ['add-currency', 'add-kind', 'add-method', 'add-owner'].forEach((id) => {
      this.querySelector(`#${id}`)?.addEventListener('change', () => {
        this.syncChipPickerSelection(id);
      });
    });

    this.querySelector('#btn-toggle-installment')?.addEventListener('click', () => {
      this.setInstallmentMode(!this.isInstallment);
    });

    const openAiModal = () => {
      this.dispatchEvent(new CustomEvent('open-ai-modal', { bubbles: true, composed: true }));
    };
    this.querySelector('#btn-open-ai-input')?.addEventListener('click', openAiModal);
    this.querySelector('#btn-open-ai-input-mobile')?.addEventListener('click', openAiModal);
    this.querySelector('#btn-clear-ai-prefill')?.addEventListener('click', () => {
      this.clearPendingAiInput();
    });

    const priceInput = this.querySelector('#add-price');
    priceInput.addEventListener('input', (e) => {
      formatInputElementWithCommas(e.target);
      const sum = parsePrice(e.target.value);
      store.setCurrentPriceInput(sum);
      this.updatePriceEvalBadge(sum);
      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: sum }
      }));
      if (this.isInstallment) {
        this.autofillEvenMonthly();
      }
    });

    const firstInput = this.querySelector('#add-installment-first');
    firstInput?.addEventListener('input', (e) => {
      formatInputElementWithCommas(e.target);
      this.recalculateMonthlyFromFirst();
    });

    const monthlyInput = this.querySelector('#add-installment-monthly');
    monthlyInput?.addEventListener('input', (e) => {
      formatInputElementWithCommas(e.target);
      this.recalculateFirstFromMonthly();
    });

    const currSelect = this.querySelector('#add-currency') || this.querySelector('#add-country');
    currSelect?.addEventListener('change', () => {
      this.updatePriceEvalBadge(store.getState().currentPriceInput);
      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: store.getState().currentPriceInput }
      }));
      this.updateInstallmentPreview();
    });

    this.querySelector('#add-installment-months')?.addEventListener('input', () => {
      if (this.isInstallment) {
        this.autofillEvenMonthly();
      }
    });

    ['#add-date', '#add-memo'].forEach((sel) => {
      this.querySelector(sel)?.addEventListener('input', () => {
        if (sel === '#add-date') this.syncDateQuickButtons();
        this.updateInstallmentPreview();
      });
    });
    this.querySelector('#add-date')?.addEventListener('change', () => {
      this.syncDateQuickButtons();
      this.updateInstallmentPreview();
    });

    // Keyboard shortcut within form: Cmd/Ctrl + Enter submits
    this.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        this.submitItem();
      }
    });
  }

  disconnectedCallback() {
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  setOptions(groupedOptions) {
    this.options = groupedOptions;
    this.renderDropdowns();
  }

  setExistingItems(items) {
    this.existingItems = items || [];
  }

  syncDateQuickButtons() {
    const dateEl = this.querySelector('#add-date');
    if (!dateEl) return;
    const now = new Date();
    const todayStr = getTodayLocalDate(now);
    const yesterdayStr = getTodayLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    const val = dateEl.value;
    this.querySelectorAll('.btn-date-quick').forEach(btn => {
      const offset = Number(btn.dataset.dateOffset) || 0;
      const match = (offset === 0 && val === todayStr) || (offset === -1 && val === yesterdayStr);
      btn.classList.toggle('active', match);
    });
  }

  setInstallmentMode(enabled) {
    this.isInstallment = Boolean(enabled);
    const btn = this.querySelector('#btn-toggle-installment');
    const panel = this.querySelector('#installment-panel');
    const priceLabel = this.querySelector('#add-price-label');
    const priceInput = this.querySelector('#add-price');
    const monthsInput = this.querySelector('#add-installment-months');
    const firstInput = this.querySelector('#add-installment-first');
    const monthlyInput = this.querySelector('#add-installment-monthly');

    if (btn) {
      btn.classList.toggle('active', this.isInstallment);
      btn.setAttribute('aria-pressed', String(this.isInstallment));
    }
    if (panel) {
      panel.style.display = this.isInstallment ? 'block' : 'none';
    }
    if (priceLabel) {
      priceLabel.textContent = this.isInstallment ? '총 금액' : '금액';
    }
    if (priceInput) {
      priceInput.placeholder = this.isInstallment
        ? '총 금액 (예: 100,000)'
        : '금액 (예: 15,000 또는 10 20)';
    }
    if (monthsInput) {
      monthsInput.required = this.isInstallment;
    }
    if (firstInput) {
      firstInput.required = this.isInstallment;
    }
    if (monthlyInput) {
      monthlyInput.required = this.isInstallment;
    }
    const mobileSubmitBtn = this.querySelector('#btn-add-mobile');
    if (mobileSubmitBtn) {
      mobileSubmitBtn.textContent = this.isInstallment ? '할부 등록하기' : '항목 추가하기';
    }

    if (this.isInstallment) {
      if ((!firstInput?.value && !monthlyInput?.value) && priceInput?.value.trim() && monthsInput?.value.trim()) {
        this.autofillEvenMonthly();
      } else {
        this.updateInstallmentPreview();
      }
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        panel?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      }
      if (priceInput && priceInput.value.trim() && monthsInput && !monthsInput.value) {
        monthsInput.focus();
      }
    }
  }

  autofillEvenMonthly() {
    const totalRaw = this.querySelector('#add-price')?.value || '';
    const monthsRaw = this.querySelector('#add-installment-months')?.value || '';
    const firstInput = this.querySelector('#add-installment-first');
    const monthlyInput = this.querySelector('#add-installment-monthly');
    if (!firstInput || !monthlyInput) return;

    const split = computeDefaultInstallmentSplit(totalRaw, monthsRaw);
    if (!split.valid) {
      firstInput.value = '';
      monthlyInput.value = '';
      this.updateInstallmentPreview();
      return;
    }

    firstInput.value = formatNumberWithCommas(split.firstMonthPrice);
    monthlyInput.value = formatNumberWithCommas(split.monthlyPrice);
    this.updateInstallmentPreview();
  }

  recalculateFirstFromMonthly() {
    const totalRaw = this.querySelector('#add-price')?.value || '';
    const monthsRaw = this.querySelector('#add-installment-months')?.value || '';
    const firstInput = this.querySelector('#add-installment-first');
    const monthlyRaw = this.querySelector('#add-installment-monthly')?.value.trim() || '';
    if (!firstInput) return;

    const split = computeDefaultInstallmentSplit(totalRaw, monthsRaw);
    if (split.valid) {
      if (!monthlyRaw) {
        firstInput.value = '';
      } else {
        const cleanedMonthly = monthlyRaw.replace(/,/g, '');
        const nMonthly = Number(cleanedMonthly);
        if (Number.isFinite(nMonthly) && nMonthly >= 0) {
          const first = Math.round((split.totalPrice - nMonthly * (split.months - 1)) * 1000000) / 1000000;
          firstInput.value = formatNumberWithCommas(first);
        }
      }
    }
    this.updateInstallmentPreview();
  }

  recalculateMonthlyFromFirst() {
    const totalRaw = this.querySelector('#add-price')?.value || '';
    const monthsRaw = this.querySelector('#add-installment-months')?.value || '';
    const firstRaw = this.querySelector('#add-installment-first')?.value.trim() || '';
    const monthlyInput = this.querySelector('#add-installment-monthly');
    if (!monthlyInput) return;

    const split = computeDefaultInstallmentSplit(totalRaw, monthsRaw);
    if (split.valid) {
      if (!firstRaw) {
        monthlyInput.value = '';
      } else {
        const cleanedFirst = firstRaw.replace(/,/g, '');
        const nFirst = Number(cleanedFirst);
        if (Number.isFinite(nFirst) && nFirst >= 0) {
          const monthly = Math.max(0, Math.floor((split.totalPrice - nFirst) / (split.months - 1)));
          monthlyInput.value = formatNumberWithCommas(monthly);
        }
      }
    }
    this.updateInstallmentPreview();
  }

  updateInstallmentPreview() {
    if (!this.isInstallment) return;
    const previewEl = this.querySelector('#installment-preview');
    if (!previewEl) return;

    const currency = this.querySelector('#add-currency')?.value || this.querySelector('#add-country')?.value || '';
    const totalRaw = this.querySelector('#add-price')?.value.trim() || '';
    const monthsRaw = this.querySelector('#add-installment-months')?.value.trim() || '';
    const firstRaw = this.querySelector('#add-installment-first')?.value.trim() || '';
    const monthlyRaw = this.querySelector('#add-installment-monthly')?.value.trim() || '';
    const startDate = this.querySelector('#add-date')?.value || '';
    const memo = this.querySelector('#add-memo')?.value.trim() || '';

    if (!totalRaw || !monthsRaw || !firstRaw || !monthlyRaw) {
      previewEl.classList.remove('is-error', 'is-valid');
      previewEl.textContent = '총 금액과 개월수를 입력하면 월 평균(내림)으로 자동 계산되며, 첫 달이 나머지 금액을 흡수합니다.';
      return;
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
      return;
    }

    const { firstMonthPrice, monthlyPrice, totalPrice, months, schedule } = res;
    const firstDate = schedule[0].date;
    const secondYm = schedule[1].date.slice(0, 7);
    const lastYm = schedule[months - 1].date.slice(0, 7);
    const rangeLabel = months === 2 ? secondYm : `${secondYm} ~ ${lastYm}`;

    previewEl.classList.remove('is-error');
    previewEl.classList.add('is-valid');
    previewEl.innerHTML =
      `<span>1회차 (${firstDate}): <strong>${formatCurrency(firstMonthPrice, currency)}</strong></span>` +
      `<span class="preview-sep">·</span>` +
      `<span>2~${months}회차 (${rangeLabel}): <strong>${formatCurrency(monthlyPrice, currency)}</strong>/월</span>` +
      `<span class="preview-sep">·</span>` +
      `<span>총액 ${formatCurrency(totalPrice, currency)}</span>`;
  }

  escape(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  updatePriceEvalBadge(sum) {
    const badge = this.querySelector('#add-price-eval-badge');
    if (!badge) return;
    const numeric = Number(sum) || 0;
    if (numeric > 0) {
      const curr = this.querySelector('#add-currency')?.value || this.querySelector('#add-country')?.value || '';
      badge.textContent = `= ${formatCurrency(numeric, curr)}`;
      badge.style.display = 'inline-flex';
    } else {
      badge.textContent = '';
      badge.style.display = 'none';
    }
  }

  syncChipPickerSelection(selectId) {
    const selectEl = this.querySelector(`#${selectId}`);
    const picker = this.querySelector(`.mobile-chip-picker[data-select-id="${selectId}"]`);
    if (!selectEl || !picker) return;
    const val = selectEl.value;
    picker.querySelectorAll('.mobile-option-chip').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.value === val);
    });
  }

  setSubmittingState(submitting) {
    this.isSubmitting = submitting;
    [this.querySelector('#btn-add'), this.querySelector('#btn-add-mobile')].forEach(btn => {
      if (!btn) return;
      btn.disabled = submitting;
      btn.classList.toggle('loading', submitting);
    });
  }

  renderDropdowns() {
    const populate = (sel, list, pickerSel) => {
      const el = this.querySelector(sel);
      if (!el || !list || list.length === 0) return;
      const prev = el.value;
      el.innerHTML = list.map(opt => `<option value="${this.escape(opt)}">${this.escape(opt)}</option>`).join('');
      if (prev && list.includes(prev)) {
        el.value = prev;
      }

      if (pickerSel) {
        const picker = this.querySelector(pickerSel);
        const fieldCell = el.closest('.field-cell');
        if (picker && fieldCell) {
          const useChips = list.length > 0 && list.length <= 16;
          fieldCell.classList.toggle('mobile-has-chips', useChips);
          if (useChips) {
            picker.innerHTML = list.map(opt => `
              <button type="button" class="mobile-option-chip ${opt === el.value ? 'active' : ''}" data-value="${this.escape(opt)}">
                ${this.escape(opt)}
              </button>
            `).join('');
          } else {
            picker.innerHTML = '';
          }
        }
      }
    };

    const currList = this.options.currencies || this.options.countries || [];
    populate('#add-currency', currList, '#add-chips-currency');
    populate('#add-country', currList);
    populate('#add-kind', this.options.kinds, '#add-chips-kind');
    populate('#add-method', this.options.methods, '#add-chips-method');
    populate('#add-owner', this.options.owners, '#add-chips-owner');
  }

  calculatePriceSum(str) {
    return parsePrice(str);
  }

  selectOptionValue(selectEl, rawVal) {
    if (!selectEl || !rawVal) return false;
    const target = String(rawVal).trim();
    if (!target) return false;
    const options = Array.from(selectEl.options || []);
    const exact = options.find((opt) => opt.value === target);
    if (exact) {
      selectEl.value = exact.value;
      this.syncChipPickerSelection(selectEl.id);
      return true;
    }
    const lower = target.toLowerCase();
    const ci = options.find((opt) => opt.value.toLowerCase() === lower);
    if (ci) {
      selectEl.value = ci.value;
      this.syncChipPickerSelection(selectEl.id);
      return true;
    }
    return false;
  }

  applyAiResult(result) {
    if (!result || !result.extracted) return;
    const ext = result.extracted;

    this.pendingAiInput = {
      id: result.aiInputId || '',
      inputType: result.inputType || 'image',
      filename: result.filename || '',
      fileUrl: result.fileUrl || '',
      sourceText: result.sourceText || ''
    };

    const currSelect = this.querySelector('#add-currency') || this.querySelector('#add-country');
    if (ext.currency) {
      this.selectOptionValue(currSelect, ext.currency);
    }
    if (ext.kind) {
      this.selectOptionValue(this.querySelector('#add-kind'), ext.kind);
    }
    if (ext.method) {
      this.selectOptionValue(this.querySelector('#add-method'), ext.method);
    }
    if (ext.owner) {
      this.selectOptionValue(this.querySelector('#add-owner'), ext.owner);
    }

    const dateEl = this.querySelector('#add-date');
    if (dateEl && ext.date && /^\d{4}-\d{2}-\d{2}$/.test(ext.date)) {
      dateEl.value = ext.date;
      this.syncDateQuickButtons();
    }

    const priceEl = this.querySelector('#add-price');
    const numericPrice = Number(ext.price) || 0;
    if (priceEl) {
      priceEl.value = numericPrice > 0 ? formatNumberWithCommas(numericPrice) : '';
      store.setCurrentPriceInput(numericPrice);
      this.updatePriceEvalBadge(numericPrice);
      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: numericPrice }
      }));
    }

    const memoEl = this.querySelector('#add-memo');
    if (memoEl && ext.memo !== undefined) {
      memoEl.value = String(ext.memo || '');
    }

    const instMonths = Number(ext.installment_months) || 1;
    if (instMonths >= 2 && instMonths <= 120) {
      this.setInstallmentMode(true);
      const monthsInput = this.querySelector('#add-installment-months');
      if (monthsInput) {
        monthsInput.value = String(instMonths);
      }
      this.autofillEvenMonthly();
    } else {
      this.setInstallmentMode(false);
    }

    const banner = this.querySelector('#ai-prefill-banner');
    const infoEl = this.querySelector('#ai-prefill-info');
    if (banner && infoEl) {
      const sourceLabel = this.pendingAiInput.inputType === 'image'
        ? `🖼️ ${this.pendingAiInput.filename || '이미지'}`
        : `📄 ${this.pendingAiInput.filename || '텍스트'}`;
      infoEl.textContent = `✨ AI 분석 결과 입력됨 (${sourceLabel}) — 내용을 확인·수정한 뒤 추가하세요.`;
      banner.style.display = 'flex';
    }

    if (typeof window === 'undefined' || window.innerWidth > 768) {
      priceEl?.focus();
    }
  }

  clearPendingAiInput() {
    this.pendingAiInput = null;
    const banner = this.querySelector('#ai-prefill-banner');
    const infoEl = this.querySelector('#ai-prefill-info');
    if (infoEl) infoEl.textContent = '';
    if (banner) banner.style.display = 'none';
  }

  async submitItem() {
    if (this.isSubmitting) return;

    const currency = this.querySelector('#add-currency')?.value || this.querySelector('#add-country')?.value || '';
    const country = currency;
    const date = this.querySelector('#add-date')?.value || '';
    const kind = this.querySelector('#add-kind')?.value || '';
    const method = this.querySelector('#add-method')?.value || '';
    const owner = this.querySelector('#add-owner')?.value || '';
    const priceInput = this.querySelector('#add-price');
    const memoInput = this.querySelector('#add-memo');
    const monthsInput = this.querySelector('#add-installment-months');
    const firstInput = this.querySelector('#add-installment-first');
    const monthlyInput = this.querySelector('#add-installment-monthly');

    if (!priceInput) return;
    const price = priceInput.value.trim();
    const memo = memoInput ? memoInput.value.trim() : '';

    if (!price) {
      priceInput.focus();
      return;
    }

    if (this.isInstallment) {
      const monthsVal = monthsInput?.value.trim() || '';
      const firstVal = firstInput?.value.trim() || '';
      const monthlyVal = monthlyInput?.value.trim() || '';
      const res = computeInstallmentSchedule({
        totalPrice: price,
        firstMonthPrice: firstVal,
        monthlyPrice: monthlyVal,
        months: monthsVal,
        startDate: date,
        memo
      });

      if (!res.valid) {
        this.updateInstallmentPreview();
        if (!monthsVal || Number(monthsVal) < 2) {
          monthsInput?.focus();
        } else if (!firstVal) {
          firstInput?.focus();
        } else if (!monthlyVal) {
          monthlyInput?.focus();
        } else {
          firstInput?.focus();
        }
        return;
      }

      if (this.existingItems && this.existingItems.length > 0) {
        const firstEntry = res.schedule[0];
        const duplicateFound = this.existingItems.find(i =>
          i.date === firstEntry.date &&
          Number(i.price) === firstEntry.price &&
          i.memo === firstEntry.memo
        );
        if (duplicateFound) {
          const confirmMsg = `[할부 중복 등록 확인]\n${firstEntry.date}에 동일한 1회차 할부 내역이 이미 존재합니다:\n` +
            `- 1회차 금액: ${formatCurrency(firstEntry.price, country)}\n` +
            `- 메모: ${duplicateFound.memo}\n\n` +
            `그래도 ${res.months}개월 할부를 추가하시겠습니까?`;
          if (!confirm(confirmMsg)) {
            return;
          }
        }
      }

      this.setSubmittingState(true);

      try {
        const aiMeta = this.pendingAiInput?.id
          ? { ai_input: this.pendingAiInput.id, ai_source_type: this.pendingAiInput.inputType }
          : {};
        this.dispatchEvent(new CustomEvent('add-installment', {
          bubbles: true,
          composed: true,
          detail: {
            currency,
            country,
            date,
            kind,
            method,
            owner,
            totalPrice: res.totalPrice,
            firstMonthPrice: res.firstMonthPrice,
            monthlyPrice: res.monthlyPrice,
            months: res.months,
            memo,
            ...aiMeta
          }
        }));
        this.clearPendingAiInput();

        priceInput.value = '';
        if (memoInput) memoInput.value = '';
        if (monthsInput) monthsInput.value = '';
        if (firstInput) firstInput.value = '';
        if (monthlyInput) monthlyInput.value = '';
        this.setInstallmentMode(false);
        store.setCurrentPriceInput(0);
        this.updatePriceEvalBadge(0);

        this.dispatchEvent(new CustomEvent('price-input-changed', {
          bubbles: true,
          composed: true,
          detail: { currentPrice: 0 }
        }));

        if (typeof window === 'undefined' || window.innerWidth > 768) {
          priceInput.focus();
        } else {
          priceInput.blur();
        }
      } finally {
        setTimeout(() => {
          this.setSubmittingState(false);
        }, 300);
      }
      return;
    }

    const numericPrice = parsePrice(price);

    // Smart duplicate warning check
    if (this.existingItems && this.existingItems.length > 0) {
      const duplicateFound = this.existingItems.find(i =>
        i.date === date &&
        Number(i.price) === numericPrice &&
        (memo ? i.memo === memo : (!i.memo && i.kind === kind && i.owner === owner))
      );

      if (duplicateFound) {
        const confirmMsg = `[중복 등록 확인]\n${date}에 동일한 내역이 이미 존재합니다:\n` +
          `- 금액: ${formatCurrency(numericPrice, country)}\n` +
          `- 분류: ${duplicateFound.kind}\n` +
          `- 메모: ${duplicateFound.memo || '(없음)'}\n\n` +
          `그래도 중복으로 추가하시겠습니까?`;
        if (!confirm(confirmMsg)) {
          return;
        }
      }
    }

    // Set submitting state with button visual feedback
    this.setSubmittingState(true);

    try {
      const aiMeta = this.pendingAiInput?.id
        ? { ai_input: this.pendingAiInput.id, ai_source_type: this.pendingAiInput.inputType }
        : {};
      this.dispatchEvent(new CustomEvent('add-item', {
        bubbles: true,
        composed: true,
        detail: {
          currency,
          country,
          date,
          kind,
          method,
          owner,
          price,
          memo,
          ...aiMeta
        }
      }));
      this.clearPendingAiInput();

      // Reset inputs for next quick entry
      priceInput.value = '';
      if (memoInput) memoInput.value = '';
      store.setCurrentPriceInput(0);
      this.updatePriceEvalBadge(0);

      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: 0 }
      }));

      if (typeof window === 'undefined' || window.innerWidth > 768) {
        priceInput.focus();
      } else {
        priceInput.blur();
      }
    } finally {
      setTimeout(() => {
        this.setSubmittingState(false);
      }, 300);
    }
  }
}

customElements.define('expense-add', ExpenseAdd);
