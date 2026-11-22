import { store } from '../store.js';
import { formatInputElementWithCommas } from '../api.js';

/**
 * <expense-search>
 * Single-DOM responsive form for searching expense items with Month & Period navigation.
 * Emits 'search-items' and updates store filters.
 */
export class ExpenseSearch extends HTMLElement {
  constructor() {
    super();
    const now = new Date();
    this.currentYear = now.getFullYear();
    this.currentMonth = now.getMonth() + 1; // 1-12
    this.activePeriod = 'this-month'; // 'this-month' | 'last-month' | 'all' | 'custom'
    this.options = { countries: [], currencies: [], kinds: [], methods: [], owners: [] };
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="search-container">
        <div class="mobile-sheet-header">
          <div class="sheet-drag-handle" aria-hidden="true"></div>
          <div class="sheet-header-row">
            <h3 class="sheet-title">🔍 검색 및 필터</h3>
            <button type="button" class="btn-sheet-close" id="btn-close-search-sheet" aria-label="닫기">&times;</button>
          </div>
        </div>

        <!-- Month / Period Navigator Bar (Classic Desktop only) -->
        <div class="period-navigator-bar">
          <div class="month-controls">
            <button type="button" class="btn-month-nav" id="btn-prev-month" title="이전 달">◀</button>
            <button type="button" class="month-label btn-month-label" id="month-label" title="월 선택" aria-haspopup="dialog">${this.currentYear}년 ${this.currentMonth}월</button>
            <button type="button" class="btn-month-nav" id="btn-next-month" title="다음 달">▶</button>
          </div>
        </div>

        <!-- Dynamic Filter Chips Strip (Desktop) -->
        <div class="active-chips-bar" id="active-chips-bar" style="display: none;"></div>

        <!-- Single Responsive Search Form -->
        <form class="expense-form search-form" id="search-form">
          <div class="mobile-sheet-body">
            <!-- Mobile Sort Selector -->
            <div class="mobile-sort-section">
              <span class="field-label">정렬 순서</span>
              <div class="mobile-sort-pills">
                <button type="button" class="mobile-sort-pill active" data-sort-field="date" data-sort-order="desc">최신순</button>
                <button type="button" class="mobile-sort-pill" data-sort-field="date" data-sort-order="asc">오래된순</button>
                <button type="button" class="mobile-sort-pill" data-sort-field="price" data-sort-order="desc">금액 높은순</button>
                <button type="button" class="mobile-sort-pill" data-sort-field="price" data-sort-order="asc">금액 낮은순</button>
              </div>
            </div>

            <div class="search-fields-row">
              <div class="field-cell col-currency col-country">
                <label class="field-label" for="search-currency">통화</label>
                <input type="text" id="search-currency" placeholder="Currency" />
                <div class="mobile-chip-picker mobile-filter-chips" id="search-chips-currency" data-input-id="search-currency"></div>
              </div>
              <div class="field-cell col-date">
                <div class="field-label-row">
                  <label class="field-label" for="search-date">날짜</label>
                  <button type="button" class="btn-search-all-period" id="btn-search-all-period" title="날짜 범위를 비우고 전체 기간에서 검색">전체 기간</button>
                </div>
                <input type="text" id="search-date" placeholder="YYYY-MM-DD" />
              </div>
              <div class="field-cell col-kind">
                <label class="field-label" for="search-kind">분류</label>
                <input type="text" id="search-kind" placeholder="Kind" />
                <div class="mobile-chip-picker mobile-filter-chips" id="search-chips-kind" data-input-id="search-kind"></div>
              </div>
              <div class="field-cell col-method">
                <label class="field-label" for="search-method">결제수단</label>
                <input type="text" id="search-method" placeholder="Method" />
                <div class="mobile-chip-picker mobile-filter-chips" id="search-chips-method" data-input-id="search-method"></div>
              </div>
              <div class="field-cell col-owner">
                <label class="field-label" for="search-owner">소유자</label>
                <input type="text" id="search-owner" placeholder="Owner" />
                <div class="mobile-chip-picker mobile-filter-chips" id="search-chips-owner" data-input-id="search-owner"></div>
              </div>
              <div class="field-cell col-price">
                <label class="field-label" for="search-price">금액범위</label>
                <input type="text" id="search-price" placeholder="최소 최대" inputmode="decimal" />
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
                </div>
              </div>
            </div>
          </div>

          <div class="mobile-sheet-footer">
            <button type="button" class="btn btn-secondary btn-sheet-cancel" id="btn-mobile-reset-filters">초기화</button>
            <button type="submit" class="btn btn-search-submit-mobile" id="btn-mobile-apply-filters">필터 적용하기</button>
          </div>
        </form>
      </div>
    `;

    this.bindEvents();
    this._unsubs.push(
      store.subscribe('groupedOptions', (grouped) => {
        if (grouped) {
          this.options = grouped;
          this.renderFilterChips();
        }
      })
    );
    this._unsubs.push(
      store.subscribe('sort', (sortState) => {
        this.syncSortPills(sortState);
      })
    );
    // Default to this-month filter on initial load
    this.applyPeriod('this-month', false);
  }

  disconnectedCallback() {
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  bindEvents() {
    // Month navigation
    this.querySelector('#btn-prev-month').addEventListener('click', () => this.navigateMonth(-1));
    this.querySelector('#btn-next-month').addEventListener('click', () => this.navigateMonth(1));
    this.querySelector('#month-label')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dispatchEvent(new CustomEvent('toggle-month-picker', {
        bubbles: true,
        composed: true,
        detail: { source: 'desktop' }
      }));
    });

    // All-period toggle inside Search form
    this.querySelector('#btn-search-all-period')?.addEventListener('click', () => {
      if (this.activePeriod === 'all') {
        this.setYearMonth(this.currentYear, this.currentMonth, false);
      } else {
        this.applyPeriod('all', false);
      }
    });

    // Form submit triggers search
    const form = this.querySelector('#search-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.triggerSearch();
      if (store.isUnifiedLayout()) {
        store.closeMobileSheets();
      }
    });

    const closeSheet = () => store.closeMobileSheets();
    this.querySelector('#btn-hide-search-drawer')?.addEventListener('click', closeSheet);
    this.querySelector('#btn-close-search-sheet')?.addEventListener('click', closeSheet);

    this.querySelector('#btn-mobile-reset-filters')?.addEventListener('click', () => {
      this.resetFilters();
    });

    // Mobile sort pills inside filter sheet
    this.querySelectorAll('.mobile-sort-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const field = btn.dataset.sortField || 'date';
        const order = btn.dataset.sortOrder || 'desc';
        this.dispatchEvent(new CustomEvent('sort-changed', {
          bubbles: true,
          composed: true,
          detail: { field, order }
        }));
      });
    });

    // Mobile filter quick-tap chip clicks
    this.addEventListener('click', (e) => {
      const chipBtn = e.target.closest('.mobile-filter-chips .mobile-option-chip');
      if (!chipBtn) return;
      const picker = chipBtn.closest('.mobile-filter-chips');
      const inputId = picker?.dataset.inputId;
      const inputEl = inputId ? this.querySelector(`#${inputId}`) : null;
      if (!inputEl) return;

      const val = chipBtn.dataset.value || '';
      inputEl.value = (inputEl.value.trim() === val) ? '' : val;
      this.syncFilterChipsSelection(inputId);
    });

    ['search-currency', 'search-kind', 'search-method', 'search-owner'].forEach((id) => {
      this.querySelector(`#${id}`)?.addEventListener('input', () => {
        this.syncFilterChipsSelection(id);
      });
    });

    // Enter key triggers search on any text input (skip during Korean/CJK IME composition in Safari)
    this.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        this.triggerSearch();
        if (store.isUnifiedLayout()) {
          store.closeMobileSheets();
        }
      }
    });

    // Detect manual date typing and update period state
    this.querySelector('#search-date').addEventListener('input', (e) => {
      const val = (e.target?.value || '').trim();
      this.activePeriod = val === '' ? 'all' : 'custom';
      this.updateMonthLabel();
      this.updatePillUI();
      this.emitSearchStateChanged();
    });

    const searchPriceInput = this.querySelector('#search-price');
    searchPriceInput?.addEventListener('input', () => {
      formatInputElementWithCommas(searchPriceInput);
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

  getPreviousMonth(year, month) {
    let newMonth = Number(month) - 1;
    let newYear = Number(year);
    if (newMonth < 1) {
      newMonth = 12;
      newYear -= 1;
    }
    return { year: newYear, month: newMonth };
  }

  setYearMonth(year, month, trigger = true) {
    const y = Number(year);
    const m = Number(month);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) return;
    this.currentYear = y;
    this.currentMonth = m;
    this.activePeriod = 'month';

    const range = this.getMonthRange(this.currentYear, this.currentMonth);
    this.setDateInputs(range);
    this.updateMonthLabel();
    this.updatePillUI();
    this.emitSearchStateChanged();

    if (trigger) {
      this.triggerSearch();
    }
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
    this.setYearMonth(newYear, newMonth, true);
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
    this.emitSearchStateChanged();

    if (trigger) {
      this.triggerSearch();
    }
  }

  emitSearchStateChanged() {
    this.dispatchEvent(new CustomEvent('search-state-changed', {
      bubbles: true,
      composed: true
    }));
  }

  renderFilterChips() {
    const populateChips = (pickerSel, inputId, list) => {
      const picker = this.querySelector(pickerSel);
      const inputEl = this.querySelector(`#${inputId}`);
      const fieldCell = picker?.closest('.field-cell');
      if (!picker || !fieldCell) return;

      const items = Array.isArray(list) ? list : [];
      const currentVal = inputEl?.value.trim() || '';
      fieldCell.classList.toggle('mobile-has-filter-chips', items.length > 0);
      if (items.length === 0) {
        picker.innerHTML = '';
        return;
      }

      picker.innerHTML = items.map(opt => `
        <button type="button" class="mobile-option-chip ${opt === currentVal ? 'active' : ''}" data-value="${this.escape(opt)}">
          ${this.escape(opt)}
        </button>
      `).join('');
    };

    const currList = this.options.currencies || this.options.countries || [];
    populateChips('#search-chips-currency', 'search-currency', currList);
    populateChips('#search-chips-kind', 'search-kind', this.options.kinds);
    populateChips('#search-chips-method', 'search-method', this.options.methods);
    populateChips('#search-chips-owner', 'search-owner', this.options.owners);
  }

  syncFilterChipsSelection(inputId) {
    if (!inputId) {
      ['search-currency', 'search-kind', 'search-method', 'search-owner'].forEach(id => this.syncFilterChipsSelection(id));
      return;
    }
    const inputEl = this.querySelector(`#${inputId}`);
    const picker = this.querySelector(`.mobile-filter-chips[data-input-id="${inputId}"]`);
    if (!inputEl || !picker) return;
    const val = inputEl.value.trim();
    picker.querySelectorAll('.mobile-option-chip').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.value === val);
    });
  }

  syncSortPills(sortState) {
    const s = sortState || { field: null, order: 'desc' };
    const effectiveField = s.field || 'date';
    const effectiveOrder = s.order || 'desc';
    this.querySelectorAll('.mobile-sort-pill').forEach(btn => {
      const matches = btn.dataset.sortField === effectiveField && btn.dataset.sortOrder === effectiveOrder;
      btn.classList.toggle('active', matches);
    });
  }

  setDateInputs(val) {
    const d = this.querySelector('#search-date');
    if (d) d.value = val;
  }

  updateMonthLabel() {
    const label = this.querySelector('#month-label');
    if (label) {
      label.textContent = this.activePeriod === 'all'
        ? '전체 기간'
        : `${this.currentYear}년 ${this.currentMonth}월`;
    }
  }

  updatePillUI() {
    const allBtn = this.querySelector('#btn-search-all-period');
    if (allBtn) {
      allBtn.classList.toggle('active', this.activePeriod === 'all');
    }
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
      memo: this.querySelector('#search-memo')?.value.trim() || ''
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
    this.syncFilterChipsSelection();
    this.renderActiveChips();
    this.triggerSearch();
  }

  clearFilter(type) {
    const targetType = (type === 'country') ? 'currency' : type;
    const input = this.querySelector(`#search-${targetType}`) || this.querySelector(`#search-${type}`);
    if (input) input.value = '';
    this.syncFilterChipsSelection();
    this.renderActiveChips();
    this.triggerSearch();
  }

  getActiveChips() {
    const labels = {
      currency: '통화',
      kind: '분류',
      method: '결제',
      owner: '소유자',
      price: '금액',
      memo: '메모'
    };

    const chips = [];
    for (const [key, label] of Object.entries(labels)) {
      const val = this.querySelector(`#search-${key}`)?.value.trim();
      if (val) {
        chips.push({ key, label, val });
      }
    }
    return chips;
  }

  renderActiveChips() {
    const chipsBar = this.querySelector('#active-chips-bar');
    const chips = this.getActiveChips();

    if (chipsBar) {
      if (chips.length === 0) {
        chipsBar.innerHTML = '';
        chipsBar.style.display = 'none';
      } else {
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
    }

    this.emitSearchStateChanged();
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
    this.syncFilterChipsSelection();
    this.renderActiveChips();
    store.setChartSelectedKinds(null);
    this.applyPeriod('this-month', true);
  }
}

customElements.define('expense-search', ExpenseSearch);
