/**
 * <expense-search>
 * Filter row / card for searching expense items
 */
export class ExpenseSearch extends HTMLElement {
  constructor() {
    super();
    this.limit = true;
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="search-container">
        <!-- Desktop Table-Row Layout -->
        <div class="desktop-row">
          <div class="cell col-country">
            <input type="text" id="search-country" placeholder="Country" />
          </div>
          <div class="cell col-date">
            <input type="text" id="search-date" placeholder="Date (YYYY-MM-DD)" />
          </div>
          <div class="cell col-kind">
            <input type="text" id="search-kind" placeholder="Kind" />
          </div>
          <div class="cell col-method">
            <input type="text" id="search-method" placeholder="Method" />
          </div>
          <div class="cell col-owner">
            <input type="text" id="search-owner" placeholder="Owner" />
          </div>
          <div class="cell col-price">
            <input type="text" id="search-price" placeholder="Price min max" />
          </div>
          <div class="cell col-memo">
            <input type="text" id="search-memo" placeholder="Memo" />
          </div>
          <div class="cell col-actions">
            <div class="search-actions">
              <button type="button" class="btn-search-trigger" id="btn-search" title="검색 (Ctrl+Enter)">
                <svg class="icon" viewBox="0 0 20 20" fill="none" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m19 19-4-4m0-7A7 7 0 1 1 1 8a7 7 0 0 1 14 0Z"/>
                </svg>
              </button>
              <label class="limit-switch" title="1000개 제한 토글 (Alt+Enter)">
                <input type="checkbox" id="search-limit" checked />
                <span class="limit-slider"></span>
              </label>
            </div>
          </div>
        </div>

        <!-- Mobile Filter Form Layout -->
        <div class="mobile-filter-card">
          <div class="mobile-grid">
            <div class="mobile-field">
              <label>국가</label>
              <input type="text" id="m-search-country" placeholder="Country" />
            </div>
            <div class="mobile-field">
              <label>날짜</label>
              <input type="text" id="m-search-date" placeholder="YYYY-MM-DD" />
            </div>
            <div class="mobile-field">
              <label>분류</label>
              <input type="text" id="m-search-kind" placeholder="Kind" />
            </div>
            <div class="mobile-field">
              <label>결제수단</label>
              <input type="text" id="m-search-method" placeholder="Method" />
            </div>
            <div class="mobile-field">
              <label>소유자</label>
              <input type="text" id="m-search-owner" placeholder="Owner" />
            </div>
            <div class="mobile-field">
              <label>금액범위</label>
              <input type="text" id="m-search-price" placeholder="최소 최대" />
            </div>
            <div class="mobile-field full">
              <label>메모</label>
              <input type="text" id="m-search-memo" placeholder="검색할 메모 키워드" />
            </div>
          </div>
          <div class="mobile-actions">
            <label class="mobile-limit-toggle">
              <input type="checkbox" id="m-search-limit" checked />
              <span>최대 1000개 표시</span>
            </label>
            <div class="mobile-btns">
              <button type="button" class="btn btn-secondary" id="m-btn-reset">초기화</button>
              <button type="button" class="btn btn-primary" id="m-btn-search">검색</button>
            </div>
          </div>
        </div>
      </div>
    `;

    // Sync desktop and mobile inputs
    this.syncInputs();

    // Event listeners
    this.querySelector('#btn-search').addEventListener('click', () => this.triggerSearch());
    this.querySelector('#m-btn-search').addEventListener('click', () => this.triggerSearch());

    this.querySelector('#m-btn-reset').addEventListener('click', () => this.resetFilters());

    const limitCheckbox = this.querySelector('#search-limit');
    const mLimitCheckbox = this.querySelector('#m-search-limit');

    limitCheckbox.addEventListener('change', (e) => {
      this.limit = e.target.checked;
      mLimitCheckbox.checked = this.limit;
      this.triggerSearch();
    });

    mLimitCheckbox.addEventListener('change', (e) => {
      this.limit = e.target.checked;
      limitCheckbox.checked = this.limit;
      this.triggerSearch();
    });

    // Enter key triggers search on any text input
    this.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.triggerSearch();
      }
    });
  }

  syncInputs() {
    const pairs = [
      ['#search-country', '#m-search-country'],
      ['#search-date', '#m-search-date'],
      ['#search-kind', '#m-search-kind'],
      ['#search-method', '#m-search-method'],
      ['#search-owner', '#m-search-owner'],
      ['#search-price', '#m-search-price'],
      ['#search-memo', '#m-search-memo']
    ];

    pairs.forEach(([dSel, mSel]) => {
      const dInput = this.querySelector(dSel);
      const mInput = this.querySelector(mSel);
      if (dInput && mInput) {
        dInput.addEventListener('input', () => { mInput.value = dInput.value; });
        mInput.addEventListener('input', () => { dInput.value = mInput.value; });
      }
    });
  }

  getFilters() {
    return {
      country: this.querySelector('#search-country').value.trim(),
      date: this.querySelector('#search-date').value.trim(),
      kind: this.querySelector('#search-kind').value.trim(),
      method: this.querySelector('#search-method').value.trim(),
      owner: this.querySelector('#search-owner').value.trim(),
      price: this.querySelector('#search-price').value.trim(),
      memo: this.querySelector('#search-memo').value.trim(),
      limit: String(this.limit)
    };
  }

  triggerSearch() {
    this.dispatchEvent(new CustomEvent('search-items', {
      bubbles: true,
      composed: true,
      detail: this.getFilters()
    }));
  }

  resetFilters() {
    const inputs = this.querySelectorAll('input[type="text"]');
    inputs.forEach(input => input.value = '');
    this.triggerSearch();
  }

  toggleLimit() {
    this.limit = !this.limit;
    const limitCheckbox = this.querySelector('#search-limit');
    const mLimitCheckbox = this.querySelector('#m-search-limit');
    if (limitCheckbox) limitCheckbox.checked = this.limit;
    if (mLimitCheckbox) mLimitCheckbox.checked = this.limit;
    this.triggerSearch();
  }
}

customElements.define('expense-search', ExpenseSearch);
