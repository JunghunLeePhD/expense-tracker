import { parsePrice, formatCurrency } from '../api.js';
import { store } from '../store.js';

/**
 * <expense-add>
 * Single-DOM responsive form for creating new expense items.
 * Subscribes to store for options and duplicate checking.
 */
export class ExpenseAdd extends HTMLElement {
  constructor() {
    super();
    this.options = { countries: [], kinds: [], methods: [], owners: [] };
    this.existingItems = [];
    this.isSubmitting = false;
    this._unsubs = [];
  }

  connectedCallback() {
    const today = new Date().toISOString().split('T')[0];

    this.innerHTML = `
      <form class="expense-form add-form" id="add-form">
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
          <label class="field-label" for="add-price">금액</label>
          <input type="text" id="add-price" placeholder="금액 (예: 15000 또는 10 20)" inputmode="decimal" required />
        </div>
        <div class="field-cell col-memo">
          <label class="field-label" for="add-memo">메모</label>
          <input type="text" id="add-memo" placeholder="상세 메모" />
        </div>
        <div class="field-cell col-actions">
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

    const priceInput = this.querySelector('#add-price');
    priceInput.addEventListener('input', (e) => {
      const sum = parsePrice(e.target.value);
      store.setCurrentPriceInput(sum);
      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: sum }
      }));
    });

    const currSelect = this.querySelector('#add-currency') || this.querySelector('#add-country');
    currSelect?.addEventListener('change', () => {
      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: store.getState().currentPriceInput }
      }));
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

    if (!priceInput) return;
    const price = priceInput.value.trim();
    const memo = memoInput ? memoInput.value.trim() : '';

    if (!price) {
      priceInput.focus();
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
