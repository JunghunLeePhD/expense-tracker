import { parsePrice, formatCurrency, computeInstallmentSchedule, formatNumberWithCommas, formatInputElementWithCommas } from '../api.js';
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
              <input type="number" id="add-installment-months" min="2" max="120" step="1" placeholder="예: 6" />
            </div>
            <div class="installment-field installment-monthly-field">
              <label class="installment-label" for="add-installment-monthly">나머지 달 금액 (2회차~)</label>
              <div class="installment-monthly-wrap">
                <input type="text" id="add-installment-monthly" inputmode="decimal" placeholder="예: 33,300 (첫달은 총액에서 자동 차감)" />
                <button type="button" class="btn-installment-even" id="btn-installment-even" title="총 금액 ÷ 개월수로 월 금액 자동 채우기">÷N 균등</button>
              </div>
            </div>
          </div>
          <div class="installment-preview" id="installment-preview">
            총 금액, 개월수, 나머지 달 금액(2회차~)을 입력하면 1회차 금액이 자동 계산됩니다.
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
      this.autofillEvenMonthly();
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
      this.updateInstallmentPreview();
    });

    const monthlyInput = this.querySelector('#add-installment-monthly');
    monthlyInput?.addEventListener('input', (e) => {
      formatInputElementWithCommas(e.target);
      this.updateInstallmentPreview();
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

    ['#add-date', '#add-memo', '#add-installment-months'].forEach((sel) => {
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
    if (monthlyInput) {
      monthlyInput.required = this.isInstallment;
    }

    if (this.isInstallment) {
      this.updateInstallmentPreview();
      if (priceInput && priceInput.value.trim() && monthsInput && !monthsInput.value) {
        monthsInput.focus();
      }
    }
  }

  autofillEvenMonthly() {
    const total = parsePrice(this.querySelector('#add-price')?.value || '');
    const months = Number(this.querySelector('#add-installment-months')?.value || '');
    const monthlyInput = this.querySelector('#add-installment-monthly');
    if (!monthlyInput) return;

    if (!Number.isFinite(total) || total <= 0) {
      this.querySelector('#add-price')?.focus();
      return;
    }
    if (!Number.isInteger(months) || months < 2) {
      this.querySelector('#add-installment-months')?.focus();
      return;
    }

    // Use whole-number floor for integer-scale currencies, 2-decimal floor for small decimals
    const even = Number.isInteger(total) && total >= months
      ? Math.floor(total / months)
      : Math.floor((total / months) * 100) / 100;
    monthlyInput.value = formatNumberWithCommas(even);
    this.updateInstallmentPreview();
  }

  updateInstallmentPreview() {
    if (!this.isInstallment) return;
    const previewEl = this.querySelector('#installment-preview');
    if (!previewEl) return;

    const currency = this.querySelector('#add-currency')?.value || this.querySelector('#add-country')?.value || '';
    const totalRaw = this.querySelector('#add-price')?.value.trim() || '';
    const monthsRaw = this.querySelector('#add-installment-months')?.value.trim() || '';
    const monthlyRaw = this.querySelector('#add-installment-monthly')?.value.trim() || '';
    const startDate = this.querySelector('#add-date')?.value || '';
    const memo = this.querySelector('#add-memo')?.value.trim() || '';

    if (!totalRaw || !monthsRaw || !monthlyRaw) {
      previewEl.classList.remove('is-error', 'is-valid');
      previewEl.textContent = '총 금액, 개월수, 나머지 달 금액(2회차~)을 입력하면 1회차 금액이 자동 계산됩니다.';
      return;
    }

    const res = computeInstallmentSchedule({
      totalPrice: totalRaw,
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
      const monthlyVal = monthlyInput?.value.trim() || '';
      const res = computeInstallmentSchedule({
        totalPrice: price,
        monthlyPrice: monthlyVal,
        months: monthsVal,
        startDate: date,
        memo
      });

      if (!res.valid) {
        this.updateInstallmentPreview();
        if (!monthsVal || Number(monthsVal) < 2) {
          monthsInput?.focus();
        } else if (!monthlyVal) {
          monthlyInput?.focus();
        } else {
          priceInput.focus();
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
            monthlyPrice: res.monthlyPrice,
            months: res.months,
            memo
          }
        }));

        priceInput.value = '';
        if (memoInput) memoInput.value = '';
        if (monthsInput) monthsInput.value = '';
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
