import { parsePrice, formatCurrency, computeDefaultInstallmentSplit, computeInstallmentSchedule, formatNumberWithCommas, formatInputElementWithCommas } from '../api.js';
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
    this._unsubs = [];
  }

  connectedCallback() {
    const today = new Date().toISOString().split('T')[0];

    this.innerHTML = `
      <form class="add-form-shell" id="add-form">
        <div class="expense-form add-form">
          <div class="field-cell col-currency col-country">
            <label class="field-label" for="add-currency">통화</label>
            <select id="add-currency" required></select>
          </div>
          <div class="field-cell col-date">
            <label class="field-label" for="add-date">날짜</label>
            <input type="date" id="add-date" value="${today}" required />
          </div>
          <div class="field-cell col-kind">
            <label class="field-label" for="add-kind">분류</label>
            <select id="add-kind" required></select>
          </div>
          <div class="field-cell col-method">
            <label class="field-label" for="add-method">결제수단</label>
            <select id="add-method" required></select>
          </div>
          <div class="field-cell col-owner">
            <label class="field-label" for="add-owner">소유자</label>
            <select id="add-owner" required></select>
          </div>
          <div class="field-cell col-price">
            <label class="field-label" id="add-price-label" for="add-price">금액</label>
            <input type="text" id="add-price" placeholder="금액 (예: 15,000 또는 10 20)" inputmode="decimal" required />
          </div>
          <div class="field-cell col-memo">
            <label class="field-label" for="add-memo">메모</label>
            <input type="text" id="add-memo" placeholder="상세 메모" />
          </div>
          <div class="field-cell col-actions">
            <div class="add-actions-group">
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
              <div class="installment-monthly-wrap">
                <input type="text" id="add-installment-monthly" inputmode="decimal" placeholder="자동 계산 / 수정 가능" />
                <button type="button" class="btn-installment-even" id="btn-installment-even" title="총 금액 ÷ 개월수 평균(내림)으로 다시 계산">÷N 평균</button>
              </div>
            </div>
          </div>
          <div class="installment-preview" id="installment-preview">
            총 금액과 개월수를 입력하면 월 평균(내림)으로 자동 계산되며, 첫 달이 나머지 금액을 흡수합니다.
          </div>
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

    this.querySelector('#btn-hide-add-drawer')?.addEventListener('click', () => {
      store.setMobileFormOpen(false);
    });

    this.querySelector('#btn-toggle-installment')?.addEventListener('click', () => {
      this.setInstallmentMode(!this.isInstallment);
    });

    this.querySelector('#btn-installment-even')?.addEventListener('click', () => {
      this.autofillEvenMonthly(true);
    });

    const priceInput = this.querySelector('#add-price');
    priceInput.addEventListener('input', (e) => {
      formatInputElementWithCommas(e.target);
      const sum = parsePrice(e.target.value);
      store.setCurrentPriceInput(sum);
      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: sum }
      }));
      if (this.isInstallment) {
        this.autofillEvenMonthly(false);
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
      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: store.getState().currentPriceInput }
      }));
      this.updateInstallmentPreview();
    });

    this.querySelector('#add-installment-months')?.addEventListener('input', () => {
      if (this.isInstallment) {
        this.autofillEvenMonthly(false);
      }
    });

    ['#add-date', '#add-memo'].forEach((sel) => {
      this.querySelector(sel)?.addEventListener('input', () => {
        this.updateInstallmentPreview();
      });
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

    if (this.isInstallment) {
      if ((!firstInput?.value && !monthlyInput?.value) && priceInput?.value.trim() && monthsInput?.value.trim()) {
        this.autofillEvenMonthly(false);
      } else {
        this.updateInstallmentPreview();
      }
      if (priceInput && priceInput.value.trim() && monthsInput && !monthsInput.value) {
        monthsInput.focus();
      }
    }
  }

  autofillEvenMonthly(focusOnInvalid = true) {
    const totalRaw = this.querySelector('#add-price')?.value || '';
    const monthsRaw = this.querySelector('#add-installment-months')?.value || '';
    const firstInput = this.querySelector('#add-installment-first');
    const monthlyInput = this.querySelector('#add-installment-monthly');
    if (!firstInput || !monthlyInput) return;

    const split = computeDefaultInstallmentSplit(totalRaw, monthsRaw);
    if (!split.valid) {
      if (focusOnInvalid) {
        const total = parsePrice(totalRaw);
        if (!Number.isFinite(total) || total <= 0) {
          this.querySelector('#add-price')?.focus();
        } else {
          this.querySelector('#add-installment-months')?.focus();
        }
      } else {
        firstInput.value = '';
        monthlyInput.value = '';
        this.updateInstallmentPreview();
      }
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

  renderDropdowns() {
    const populate = (sel, list) => {
      const el = this.querySelector(sel);
      if (!el || !list || list.length === 0) return;
      const prev = el.value;
      el.innerHTML = list.map(opt => `<option value="${opt}">${opt}</option>`).join('');
      if (prev && list.includes(prev)) {
        el.value = prev;
      }
    };

    const currList = this.options.currencies || this.options.countries || [];
    populate('#add-currency', currList);
    populate('#add-country', currList);
    populate('#add-kind', this.options.kinds);
    populate('#add-method', this.options.methods);
    populate('#add-owner', this.options.owners);
  }

  calculatePriceSum(str) {
    return parsePrice(str);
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

      this.isSubmitting = true;
      const btnAdd = this.querySelector('#btn-add');
      if (btnAdd) {
        btnAdd.disabled = true;
        btnAdd.classList.add('loading');
      }

      try {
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
            memo
          }
        }));

        priceInput.value = '';
        if (memoInput) memoInput.value = '';
        if (monthsInput) monthsInput.value = '';
        if (firstInput) firstInput.value = '';
        if (monthlyInput) monthlyInput.value = '';
        this.setInstallmentMode(false);
        store.setCurrentPriceInput(0);

        this.dispatchEvent(new CustomEvent('price-input-changed', {
          bubbles: true,
          composed: true,
          detail: { currentPrice: 0 }
        }));

        priceInput.focus();
      } finally {
        setTimeout(() => {
          this.isSubmitting = false;
          if (btnAdd) {
            btnAdd.disabled = false;
            btnAdd.classList.remove('loading');
          }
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
    this.isSubmitting = true;
    const btnAdd = this.querySelector('#btn-add');
    if (btnAdd) {
      btnAdd.disabled = true;
      btnAdd.classList.add('loading');
    }

    try {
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
          memo
        }
      }));

      // Reset inputs for next quick entry
      priceInput.value = '';
      if (memoInput) memoInput.value = '';
      store.setCurrentPriceInput(0);

      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: 0 }
      }));

      priceInput.focus();
    } finally {
      setTimeout(() => {
        this.isSubmitting = false;
        if (btnAdd) {
          btnAdd.disabled = false;
          btnAdd.classList.remove('loading');
        }
      }, 300);
    }
  }
}

customElements.define('expense-add', ExpenseAdd);
