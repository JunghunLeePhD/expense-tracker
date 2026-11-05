/**
 * <expense-add>
 * Form row / card for creating new expense items
 */
export class ExpenseAdd extends HTMLElement {
  constructor() {
    super();
    this.options = { countries: [], kinds: [], methods: [], owners: [] };
  }

  connectedCallback() {
    const today = new Date().toISOString().split('T')[0];

    this.innerHTML = `
      <div class="add-container">
        <!-- Desktop Table-Row Layout -->
        <div class="desktop-row">
          <div class="cell col-country">
            <select id="add-country" required></select>
          </div>
          <div class="cell col-date">
            <input type="date" id="add-date" value="${today}" required />
          </div>
          <div class="cell col-kind">
            <select id="add-kind" required></select>
          </div>
          <div class="cell col-method">
            <select id="add-method" required></select>
          </div>
          <div class="cell col-owner">
            <select id="add-owner" required></select>
          </div>
          <div class="cell col-price">
            <input type="text" id="add-price" placeholder="0 or 10 20.5" inputmode="decimal" required />
          </div>
          <div class="cell col-memo">
            <input type="text" id="add-memo" placeholder="Memo" />
          </div>
          <div class="cell col-actions">
            <button type="button" class="btn-add-trigger" id="btn-add" title="추가 (Cmd+Enter)">
              <svg class="icon" viewBox="0 0 64 64" fill="none" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="6" d="M32 48V10M18 24L32 10l14 14" />
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="6" d="M10 46v12h44V46" />
              </svg>
            </button>
          </div>
        </div>

        <!-- Mobile Form Card Layout -->
        <div class="mobile-add-card">
          <div class="mobile-grid">
            <div class="mobile-field">
              <label>국가</label>
              <select id="m-add-country" required></select>
            </div>
            <div class="mobile-field">
              <label>날짜</label>
              <input type="date" id="m-add-date" value="${today}" required />
            </div>
            <div class="mobile-field">
              <label>분류</label>
              <select id="m-add-kind" required></select>
            </div>
            <div class="mobile-field">
              <label>결제수단</label>
              <select id="m-add-method" required></select>
            </div>
            <div class="mobile-field">
              <label>소유자</label>
              <select id="m-add-owner" required></select>
            </div>
            <div class="mobile-field">
              <label>금액</label>
              <input type="text" id="m-add-price" placeholder="금액 (예: 15000 또는 10 20)" inputmode="decimal" required />
            </div>
            <div class="mobile-field full">
              <label>메모</label>
              <input type="text" id="m-add-memo" placeholder="상세 메모" />
            </div>
          </div>
          <div class="mobile-add-btn-wrap">
            <button type="button" class="btn btn-add-full" id="m-btn-add">
              <span>항목 추가 (Add Item)</span>
            </button>
          </div>
        </div>
      </div>
    `;

    this.syncInputs();
    this.renderDropdowns();

    // Event listeners
    this.querySelector('#btn-add').addEventListener('click', () => this.submitItem());
    this.querySelector('#m-btn-add').addEventListener('click', () => this.submitItem());

    // Live price calculation dispatch
    const handlePriceChange = (val) => {
      const sum = this.calculatePriceSum(val);
      this.dispatchEvent(new CustomEvent('price-input-changed', {
        bubbles: true,
        composed: true,
        detail: { currentPrice: sum }
      }));
    };

    this.querySelector('#add-price').addEventListener('input', (e) => handlePriceChange(e.target.value));
    this.querySelector('#m-add-price').addEventListener('input', (e) => handlePriceChange(e.target.value));

    // Cmd+Enter or Enter in Memo/Price submits
    this.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        this.submitItem();
      }
    });
  }

  syncInputs() {
    const pairs = [
      ['#add-country', '#m-add-country'],
      ['#add-date', '#m-add-date'],
      ['#add-kind', '#m-add-kind'],
      ['#add-method', '#m-add-method'],
      ['#add-owner', '#m-add-owner'],
      ['#add-price', '#m-add-price'],
      ['#add-memo', '#m-add-memo']
    ];

    pairs.forEach(([dSel, mSel]) => {
      const d = this.querySelector(dSel);
      const m = this.querySelector(mSel);
      if (d && m) {
        d.addEventListener('change', () => { m.value = d.value; });
        m.addEventListener('change', () => { d.value = m.value; });
        d.addEventListener('input', () => { m.value = d.value; });
        m.addEventListener('input', () => { d.value = m.value; });
      }
    });
  }

  setOptions(groupedOptions) {
    this.options = groupedOptions;
    this.renderDropdowns();
  }

  renderDropdowns() {
    const populate = (dSel, mSel, list) => {
      const d = this.querySelector(dSel);
      const m = this.querySelector(mSel);
      if (!list || list.length === 0) return;

      const html = list.map(opt => `<option value="${opt}">${opt}</option>`).join('');
      if (d) {
        const prev = d.value;
        d.innerHTML = html;
        if (prev && list.includes(prev)) d.value = prev;
      }
      if (m) {
        const prev = m.value;
        m.innerHTML = html;
        if (prev && list.includes(prev)) m.value = prev;
      }
    };

    populate('#add-country', '#m-add-country', this.options.countries);
    populate('#add-kind', '#m-add-kind', this.options.kinds);
    populate('#add-method', '#m-add-method', this.options.methods);
    populate('#add-owner', '#m-add-owner', this.options.owners);
  }

  calculatePriceSum(str) {
    if (!str) return 0;
    return String(str)
      .trim()
      .split(/\s+/)
      .map(v => Number.parseFloat(v) || 0)
      .reduce((acc, v) => acc + v, 0);
  }

  submitItem() {
    const country = this.querySelector('#add-country').value;
    const date = this.querySelector('#add-date').value;
    const kind = this.querySelector('#add-kind').value;
    const method = this.querySelector('#add-method').value;
    const owner = this.querySelector('#add-owner').value;
    const priceInput = this.querySelector('#add-price');
    const memoInput = this.querySelector('#add-memo');

    const price = priceInput.value.trim();
    const memo = memoInput.value.trim();

    if (!price) {
      priceInput.focus();
      return;
    }

    this.dispatchEvent(new CustomEvent('add-item', {
      bubbles: true,
      composed: true,
      detail: {
        country,
        date,
        kind,
        method,
        owner,
        price,
        memo
      }
    }));

    // Reset price and memo for next quick entry
    priceInput.value = '';
    memoInput.value = '';
    const mPrice = this.querySelector('#m-add-price');
    const mMemo = this.querySelector('#m-add-memo');
    if (mPrice) mPrice.value = '';
    if (mMemo) mMemo.value = '';

    this.dispatchEvent(new CustomEvent('price-input-changed', {
      bubbles: true,
      composed: true,
      detail: { currentPrice: 0 }
    }));

    priceInput.focus();
  }
}

customElements.define('expense-add', ExpenseAdd);
