import { store } from '../store.js';

/**
 * <expense-search>
 * Single-DOM responsive form for searching expense items with Month & Period navigation.
 * Emits 'search-items' and updates store filters.
 */
export class ExpenseSearch extends HTMLElement {
  constructor() {
    super();
    this.limit = true;
    const now = new Date();
    this.currentYear = now.getFullYear();
    this.currentMonth = now.getMonth() + 1; // 1-12
    this.activePeriod = 'this-month'; // 'this-month' | 'last-month' | 'all' | 'custom'
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="search-container">
        <!-- Month / Period Navigator Bar -->
        <div class="period-navigator-bar">
          <div class="month-controls">
            <button type="button" class="btn-month-nav" id="btn-prev-month" title="이전 달">◀</button>
            <span class="month-label" id="month-label">${this.currentYear}년 ${this.currentMonth}월</span>
            <button type="button" class="btn-month-nav" id="btn-next-month" title="다음 달">▶</button>
          </div>
          <div class="period-pills">
            <button type="button" class="btn-period-pill active" data-period="this-month">이번 달</button>
            <button type="button" class="btn-period-pill" data-period="last-month">지난 달</button>
            <button type="button" class="btn-period-pill" data-period="all">전체</button>
          </div>
        </div>

        <!-- Dynamic Filter Chips Strip -->
        <div class="active-chips-bar" id="active-chips-bar" style="display: none;"></div>

        <!-- Single Responsive Search Form -->
        <form class="expense-form search-form" id="search-form">
          <div class="field-cell col-currency col-country">
            <label class="field-label" for="search-currency">통화</label>
            <input type="text" id="search-currency" placeholder="Currency" />
          </div>
          <div class="field-cell col-date">
            <label class="field-label" for="search-date">날짜</label>
            <input type="text" id="search-date" placeholder="YYYY-MM-DD" />
          </div>
          <div class="field-cell col-kind">
            <label class="field-label" for="search-kind">분류</label>
            <input type="text" id="search-kind" placeholder="Kind" />
          </div>
          <div class="field-cell col-method">
            <label class="field-label" for="search-method">결제수단</label>
            <input type="text" id="search-method" placeholder="Method" />
          </div>
          <div class="field-cell col-owner">
            <label class="field-label" for="search-owner">소유자</label>
            <input type="text" id="search-owner" placeholder="Owner" />
          </div>
          <div class="field-cell col-price">
            <label class="field-label" for="search-price">금액범위</label>
            <input type="text" id="search-price" placeholder="최소 최대" />
          </div>
          <div class="field-cell col-memo">
            <label class="field-label" for="search-memo">메모</label>
            <input type="text" id="search-memo" placeholder="Memo" />
          </div>
          <div class="field-cell col-actions">
            <div class="search-actions">
              <button type="submit" class="btn-search-trigger" id="btn-search" title="검색 (Ctrl+Enter)">
                <svg class="icon" viewBox="0 0 20 20" fill="none" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m19 19-4-4m0-7A7 7 0 1 1 1 8a7 7 0 0 1 14 0Z"/>
                </svg>
              </button>
              <button type="button" class="btn-mobile-hide-drawer" id="btn-hide-search-drawer" title="검색창 접기">
                ▲ 접기
              </button>
              <label class="limit-switch" title="1000개 제한 토글 (Alt+Enter)">
                <input type="checkbox" id="search-limit" checked />
                <span class="limit-slider"></span>
              </label>
            </div>
          </div>
        </form>
      </div>
    `;

    this.bindEvents();
    // Default to this-month filter on initial load
    this.applyPeriod('this-month', false);
  }

  bindEvents() {
    // Month navigation
    this.querySelector('#btn-prev-month').addEventListener('click', () => this.navigateMonth(-1));
    this.querySelector('#btn-next-month').addEventListener('click', () => this.navigateMonth(1));

    // Period pills
    this.querySelectorAll('.btn-period-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const period = btn.dataset.period;
        if (period) this.applyPeriod(period);
      });
    });

    // Form submit triggers search
    const form = this.querySelector('#search-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.triggerSearch();
    });

    this.querySelector('#btn-hide-search-drawer')?.addEventListener('click', () => {
      store.setMobileFormOpen(false);
    });

    // Limit switch
    const limitCheckbox = this.querySelector('#search-limit');
    limitCheckbox.addEventListener('change', () => {
      this.limit = limitCheckbox.checked;
      this.triggerSearch();
    });

    // Enter key triggers search on any text input
    this.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.triggerSearch();
      }
    });

    // Detect manual date typing and update pills
    this.querySelector('#search-date').addEventListener('input', () => {
      this.activePeriod = 'custom';
      this.updatePillUI();
    });

    // Active filter chips dismiss handler
    this.querySelector('#active-chips-bar').addEventListener('click', (e) => {
      const chipClose = e.target.closest('.btn-chip-remove');
      if (chipClose) {
        const type = chipClose.dataset.type;
        if (type) {
          this.clearFilter(type);
        }
      }
    });
  }

  getMonthRange(year, month) {
    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const end = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
    return `${start} ${end}`;
  }

  navigateMonth(delta) {
    let newMonth = this.currentMonth + delta;
    let newYear = this.currentYear;
    if (newMonth < 1) {
      newMonth = 12;
      newYear -= 1;
    } else if (newMonth > 12) {
      newMonth = 1;
      newYear += 1;
    }
    this.currentYear = newYear;
    this.currentMonth = newMonth;
    this.activePeriod = 'month';

    const range = this.getMonthRange(this.currentYear, this.currentMonth);
    this.setDateInputs(range);
    this.updateMonthLabel();
    this.updatePillUI();
    this.triggerSearch();
  }

  applyPeriod(period, trigger = true) {
    this.activePeriod = period;
    const now = new Date();

    if (period === 'this-month') {
      this.currentYear = now.getFullYear();
      this.currentMonth = now.getMonth() + 1;
      const range = this.getMonthRange(this.currentYear, this.currentMonth);
      this.setDateInputs(range);
    } else if (period === 'last-month') {
      let m = now.getMonth();
      let y = now.getFullYear();
      if (m === 0) {
        m = 12;
        y -= 1;
      }
      this.currentYear = y;
      this.currentMonth = m;
      const range = this.getMonthRange(this.currentYear, this.currentMonth);
      this.setDateInputs(range);
    } else if (period === 'all') {
      this.setDateInputs('');
    }

    this.updateMonthLabel();
    this.updatePillUI();

    if (trigger) {
      this.triggerSearch();
    }
  }

  setDateInputs(val) {
    const d = this.querySelector('#search-date');
    if (d) d.value = val;
  }

  updateMonthLabel() {
    const label = this.querySelector('#month-label');
    if (label) {
      label.textContent = `${this.currentYear}년 ${this.currentMonth}월`;
    }
  }

  updatePillUI() {
    this.querySelectorAll('.btn-period-pill').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.period === this.activePeriod);
    });
  }

  getFilters() {
    const currVal = this.querySelector('#search-currency')?.value.trim() || this.querySelector('#search-country')?.value.trim() || '';
    return {
      currency: currVal,
      country: currVal,
      date: this.querySelector('#search-date')?.value.trim() || '',
      kind: this.querySelector('#search-kind')?.value.trim() || '',
      method: this.querySelector('#search-method')?.value.trim() || '',
      owner: this.querySelector('#search-owner')?.value.trim() || '',
      price: this.querySelector('#search-price')?.value.trim() || '',
      memo: this.querySelector('#search-memo')?.value.trim() || '',
      limit: String(this.limit)
    };
  }

  triggerSearch() {
    const filters = this.getFilters();
    store.setFilters(filters);
    this.renderActiveChips();
    this.dispatchEvent(new CustomEvent('search-items', {
      bubbles: true,
      composed: true,
      detail: filters
    }));
  }

  setFilter(type, value) {
    const targetType = (type === 'country') ? 'currency' : type;
    const input = this.querySelector(`#search-${targetType}`) || this.querySelector(`#search-${type}`);
    if (input) input.value = value;
    this.renderActiveChips();
    this.triggerSearch();
  }

  clearFilter(type) {
    const targetType = (type === 'country') ? 'currency' : type;
    const input = this.querySelector(`#search-${targetType}`) || this.querySelector(`#search-${type}`);
    if (input) input.value = '';
    this.renderActiveChips();
    this.triggerSearch();
  }

  renderActiveChips() {
    const chipsBar = this.querySelector('#active-chips-bar');
    if (!chipsBar) return;

    const labels = {
      currency: '통화',
      kind: '분류',
      method: '결제',
      owner: '소유자',
      memo: '메모'
    };

    const chips = [];
    for (const [key, label] of Object.entries(labels)) {
      const val = this.querySelector(`#search-${key}`)?.value.trim();
      if (val) {
        chips.push({ key, label, val });
      }
    }

    if (chips.length === 0) {
      chipsBar.innerHTML = '';
      chipsBar.style.display = 'none';
      return;
    }

    chipsBar.style.display = 'flex';
    chipsBar.innerHTML = `
      <span class="chips-title">적용된 필터:</span>
      ${chips.map(c => `
        <span class="active-filter-chip">
          <span class="chip-label">${c.label}: <strong>${this.escape(c.val)}</strong></span>
          <button type="button" class="btn-chip-remove" data-type="${c.key}" title="필터 삭제">&times;</button>
        </span>
      `).join('')}
      <button type="button" class="btn-clear-all-chips" id="btn-clear-all-chips">전체 해제</button>
    `;

    chipsBar.querySelector('#btn-clear-all-chips')?.addEventListener('click', () => {
      this.resetFilters();
    });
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

  resetFilters() {
    const inputs = this.querySelectorAll('input[type="text"]');
    inputs.forEach(input => input.value = '');
    this.renderActiveChips();
    this.applyPeriod('this-month', true);
  }

  toggleLimit() {
    this.limit = !this.limit;
    const limitCheckbox = this.querySelector('#search-limit');
    if (limitCheckbox) limitCheckbox.checked = this.limit;
    this.triggerSearch();
  }
}

customElements.define('expense-search', ExpenseSearch);
