import { store } from '../store.js';
import {
  formatInputElementWithCommas,
  normalizeDateRangeValue,
  parseSpotlightSyntax
} from '../api.js';

const FIELD_META = {
  query: { label: '검색', badgeCls: 'token-query' },
  currency: { label: '통화', badgeCls: 'token-currency' },
  kind: { label: '분류', badgeCls: 'token-kind' },
  method: { label: '결제', badgeCls: 'token-method' },
  owner: { label: '소유자', badgeCls: 'token-owner' },
  price: { label: '금액', badgeCls: 'token-price' },
  memo: { label: '메모', badgeCls: 'token-memo' },
  date: { label: '날짜', badgeCls: 'token-date' }
};

const PREFIX_CATEGORY_MAP = {
  분류: 'kind',
  kind: 'kind',
  k: 'kind',
  소유자: 'owner',
  owner: 'owner',
  o: 'owner',
  결제: 'method',
  결제수단: 'method',
  method: 'method',
  m: 'method',
  통화: 'currency',
  화폐: 'currency',
  currency: 'currency',
  c: 'currency'
};

/**
 * <expense-search>
 * Hybrid macOS Spotlight command/search modal for Unified layout,
 * preserving classic structured filter strip for Classic Desktop fallback.
 */
export class ExpenseSearch extends HTMLElement {
  constructor() {
    super();
    const now = new Date();
    this.currentYear = now.getFullYear();
    this.currentMonth = now.getMonth() + 1; // 1-12
    this.activePeriod = 'this-month'; // 'this-month' | 'last-month' | 'all' | 'custom' | 'month'
    this.options = { countries: [], currencies: [], kinds: [], methods: [], owners: [] };
    this._committedQuery = '';
    this._activeNavIndex = -1;
    this._isAdvancedOpen = false;
    this._isDateRangeOpen = false;
    this._isCalendarOpen = false;
    this._calendarViewMode = 'days'; // 'days' | 'months'
    this._activeCalendarTarget = 'start'; // 'start' | 'end'
    this._draftStartDate = '';
    this._draftEndDate = '';
    this._calYear = now.getFullYear();
    this._calMonth = now.getMonth() + 1; // 1-12
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="search-container spotlight-shell" role="dialog" aria-modal="true" aria-label="Spotlight 지출 검색">
        <!-- Month / Period Navigator Bar (Classic Desktop fallback only) -->
        <div class="period-navigator-bar">
          <div class="month-controls">
            <button type="button" class="btn-month-nav" id="btn-prev-month" title="이전 달">◀</button>
            <button type="button" class="month-label btn-month-label" id="month-label" title="월 선택" aria-haspopup="dialog">${this.currentYear}년 ${this.currentMonth}월</button>
            <button type="button" class="btn-month-nav" id="btn-next-month" title="다음 달">▶</button>
          </div>
          <div class="period-pills">
            <button type="button" class="btn-period-pill active" data-period="this-month">이번 달</button>
            <button type="button" class="btn-period-pill" data-period="last-month">지난 달</button>
            <button type="button" class="btn-period-pill" data-period="all">전체</button>
          </div>
        </div>

        <!-- Dynamic Filter Chips Strip (Classic Desktop fallback) -->
        <div class="active-chips-bar" id="active-chips-bar" style="display: none;"></div>

        <!-- Hybrid Search Form (Spotlight in Unified, Inline Bar in Classic Desktop) -->
        <form class="expense-form search-form" id="search-form">
          <!-- macOS Spotlight Header Command Bar (Unified Layout) -->
          <div class="spotlight-bar-wrap">
            <div class="spotlight-input-row">
              <span class="spotlight-search-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="11" cy="11" r="7"></circle>
                  <line x1="16.5" y1="16.5" x2="21" y2="21"></line>
                </svg>
              </span>
              <div class="spotlight-inline-bar" id="spotlight-inline-bar">
                <div class="spotlight-active-tokens" id="spotlight-active-tokens"></div>
                <input
                  type="text"
                  id="spotlight-input"
                  class="spotlight-input"
                  placeholder="다중 검색 (빵, 커피 또는 20261121, 20261122)... (⌘K)"
                  autocomplete="off"
                  autocapitalize="off"
                  spellcheck="false"
                  aria-label="Spotlight 검색어 입력"
                />
              </div>
              <button type="button" class="spotlight-clear-btn" id="btn-spotlight-clear" title="입력 지우기" aria-label="입력 지우기" style="display: none;">&times;</button>
              <button type="button" class="spotlight-close-btn" id="btn-close-search-sheet" aria-label="검색 닫기" title="닫기 (Esc)">ESC</button>
            </div>

            <div class="spotlight-scope-bar">
              <div class="spotlight-scope-pills">
                <button type="button" class="spotlight-scope-pill" id="btn-spotlight-all-period">전체 기간</button>
                <button type="button" class="spotlight-scope-pill" id="btn-spotlight-custom-period" aria-expanded="false">기간 선택</button>
                <span class="spotlight-scope-summary" id="spotlight-scope-summary">${this.currentYear}년 ${this.currentMonth}월</span>
              </div>
              <button type="button" class="spotlight-advanced-toggle" id="btn-spotlight-advanced" aria-expanded="false">
                상세 필터 ▾
              </button>
            </div>

            <div class="spotlight-date-range-panel" id="spotlight-date-range-panel">
              <div class="spotlight-date-controls-row">
                <div class="spotlight-date-inputs">
                  <button type="button" class="spotlight-date-input" id="spotlight-date-start" data-date-target="start" aria-label="시작 날짜" aria-haspopup="dialog" aria-expanded="false">시작일</button>
                  <span class="spotlight-date-sep" aria-hidden="true">~</span>
                  <button type="button" class="spotlight-date-input" id="spotlight-date-end" data-date-target="end" aria-label="종료 날짜" aria-haspopup="dialog" aria-expanded="false">종료일</button>
                </div>
                <button type="button" class="spotlight-date-apply-btn" id="btn-spotlight-date-apply">적용</button>
              </div>

              <div class="spotlight-calendar-popover" id="spotlight-calendar-popover" role="dialog" aria-label="날짜 선택" style="display: none;">
                <div class="month-picker-header">
                  <button type="button" class="btn-picker-year" id="cal-prev-month" title="이전 달" aria-label="이전 달">◀</button>
                  <button type="button" class="picker-year-label btn-cal-month-switch" id="cal-month-label" title="월 선택" aria-expanded="false">${this.currentYear}년 ${this.currentMonth}월</button>
                  <button type="button" class="btn-picker-year" id="cal-next-month" title="다음 달" aria-label="다음 달">▶</button>
                  <button type="button" class="btn-picker-today" id="cal-btn-today">오늘</button>
                </div>
                <div class="calendar-weekdays-row" id="spotlight-calendar-weekdays" aria-hidden="true">
                  <span class="cal-weekday is-sun">일</span>
                  <span class="cal-weekday">월</span>
                  <span class="cal-weekday">화</span>
                  <span class="cal-weekday">수</span>
                  <span class="cal-weekday">목</span>
                  <span class="cal-weekday">금</span>
                  <span class="cal-weekday is-sat">토</span>
                </div>
                <div class="calendar-days-grid" id="spotlight-calendar-grid"></div>
                <div class="month-picker-grid spotlight-cal-month-grid" id="spotlight-cal-month-grid" style="display: none;"></div>
              </div>
            </div>
          </div>

          <div class="mobile-sheet-body spotlight-body">
            <!-- Collapsible Structured Filter Fields (Visible at top when toggled; Inline in Classic Desktop) -->
            <div class="search-fields-row spotlight-advanced-panel" id="spotlight-advanced-panel">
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
                <input type="text" id="search-date" placeholder="YYYYMMDD~YYYYMMDD 또는 YYYY-MM-DD" />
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

            <!-- Smart Autocomplete & Quick Filter Suggestions -->
            <div class="spotlight-suggestions-section" id="spotlight-suggestions-section"></div>
          </div>

          <div class="mobile-sheet-footer spotlight-footer">
            <span class="spotlight-kbd-hints" aria-hidden="true">
              <kbd>↑↓</kbd> 이동 · <kbd>↵</kbd> 적용 · <kbd>ESC</kbd> 닫기
            </span>
            <div class="spotlight-footer-actions">
              <button type="button" class="btn btn-secondary btn-sheet-cancel" id="btn-mobile-reset-filters">초기화</button>
              <button type="submit" class="btn btn-search-submit-mobile" id="btn-mobile-apply-filters">목록에 적용</button>
            </div>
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
          this.renderSpotlightSuggestions();
        }
      })
    );
    // Default to this-month filter on initial load
    this.applyPeriod('this-month', false);
  }

  disconnectedCallback() {
    this._unsubs.forEach((unsub) => unsub());
    this._unsubs = [];
  }

  bindEvents() {
    // Classic Desktop Month & Period navigation
    this.querySelector('#btn-prev-month')?.addEventListener('click', () => this.navigateMonth(-1));
    this.querySelector('#btn-next-month')?.addEventListener('click', () => this.navigateMonth(1));
    this.querySelector('#month-label')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dispatchEvent(new CustomEvent('toggle-month-picker', {
        bubbles: true,
        composed: true,
        detail: { source: 'desktop' }
      }));
    });
    this.querySelectorAll('.btn-period-pill').forEach((btn) => {
      btn.addEventListener('click', () => this.applyPeriod(btn.dataset.period, true));
    });

    // All-period toggle inside Advanced / Classic form
    this.querySelector('#btn-search-all-period')?.addEventListener('click', () => {
      if (this.activePeriod === 'all') {
        this.setYearMonth(this.currentYear, this.currentMonth, false);
      } else {
        this.applyPeriod('all', false);
      }
    });

    // Spotlight scope pills (전체 기간 토글 / 기간 선택)
    this.querySelector('#btn-spotlight-all-period')?.addEventListener('click', () => {
      this._isDateRangeOpen = false;
      this._isCalendarOpen = false;
      this.syncDateRangePanelUI();
      if (this.activePeriod === 'all') {
        this.applyPeriod('this-month', true);
      } else {
        this.applyPeriod('all', true);
      }
      this.focusSpotlightInput();
    });
    this.querySelector('#btn-spotlight-custom-period')?.addEventListener('click', () => {
      this._isDateRangeOpen = !this._isDateRangeOpen;
      if (this._isDateRangeOpen) {
        this.populateCustomDateInputsFromFilter();
        this.openSpotlightCalendar('start');
      } else {
        this._isCalendarOpen = false;
      }
      this.syncDateRangePanelUI();
    });
    this.querySelector('#spotlight-date-start')?.addEventListener('click', () => {
      if (this._isCalendarOpen && this._activeCalendarTarget === 'start') {
        this._isCalendarOpen = false;
        this.syncDateRangePanelUI();
      } else {
        this.openSpotlightCalendar('start');
      }
    });
    this.querySelector('#spotlight-date-end')?.addEventListener('click', () => {
      if (this._isCalendarOpen && this._activeCalendarTarget === 'end') {
        this._isCalendarOpen = false;
        this.syncDateRangePanelUI();
      } else {
        this.openSpotlightCalendar('end');
      }
    });
    this.querySelector('#cal-prev-month')?.addEventListener('click', () => {
      if (this._calendarViewMode === 'months') {
        this._calYear -= 1;
        this.renderSpotlightCalendar();
      } else {
        this.stepSpotlightCalendarMonth(-1);
      }
    });
    this.querySelector('#cal-next-month')?.addEventListener('click', () => {
      if (this._calendarViewMode === 'months') {
        this._calYear += 1;
        this.renderSpotlightCalendar();
      } else {
        this.stepSpotlightCalendarMonth(1);
      }
    });
    this.querySelector('#cal-month-label')?.addEventListener('click', () => {
      this._calendarViewMode = this._calendarViewMode === 'months' ? 'days' : 'months';
      this.renderSpotlightCalendar();
    });
    this.querySelector('#cal-btn-today')?.addEventListener('click', () => {
      const now = new Date();
      this._calYear = now.getFullYear();
      this._calMonth = now.getMonth() + 1;
      if (this._calendarViewMode === 'months') {
        this._calendarViewMode = 'days';
        this.renderSpotlightCalendar();
        return;
      }
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      this.selectSpotlightCalendarDay(todayIso);
    });
    this.querySelector('#spotlight-cal-month-grid')?.addEventListener('click', (e) => {
      const monthBtn = e.target.closest('[data-cal-month]');
      if (!monthBtn) return;
      const monthNum = Number(monthBtn.dataset.calMonth);
      if (monthNum >= 1 && monthNum <= 12) {
        this._calMonth = monthNum;
        this._calendarViewMode = 'days';
        this.renderSpotlightCalendar();
      }
    });
    this.querySelector('#spotlight-calendar-grid')?.addEventListener('click', (e) => {
      const dayBtn = e.target.closest('.btn-picker-day[data-iso-date]');
      if (!dayBtn) return;
      this.selectSpotlightCalendarDay(dayBtn.dataset.isoDate);
    });
    this.querySelector('#btn-spotlight-date-apply')?.addEventListener('click', () => {
      this.applyCustomDateRangeFromInputs();
    });

    // Collapsible advanced structured filters toggle
    this.querySelector('#btn-spotlight-advanced')?.addEventListener('click', () => {
      this._isAdvancedOpen = !this._isAdvancedOpen;
      this.syncAdvancedPanelUI();
      if (this._isAdvancedOpen) {
        const body = this.querySelector('.spotlight-body');
        if (body) body.scrollTop = 0;
      }
    });

    // Form submit applies Spotlight + structured filters to the main list
    const form = this.querySelector('#search-form');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.applyAndCloseSpotlight();
    });

    const closeSheet = () => store.closeMobileSheets();
    this.querySelector('#btn-hide-search-drawer')?.addEventListener('click', closeSheet);
    this.querySelector('#btn-close-search-sheet')?.addEventListener('click', closeSheet);

    this.querySelector('#btn-mobile-reset-filters')?.addEventListener('click', () => {
      this.resetFilters();
      this.focusSpotlightInput();
    });

    // Spotlight main command input typing
    const spotlightInput = this.querySelector('#spotlight-input');
    spotlightInput?.addEventListener('input', () => {
      this._activeNavIndex = -1;
      this.syncClearButtonUI();
      this.renderSpotlightSuggestions();
    });

    spotlightInput?.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.moveSpotlightNav(1);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.moveSpotlightNav(-1);
        return;
      }
      if (e.key === 'Backspace' && !spotlightInput.value) {
        if (this.removeLastActiveToken()) {
          e.preventDefault();
        }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        const navItems = this.getSpotlightNavItems();
        if (this._activeNavIndex >= 0 && navItems[this._activeNavIndex]) {
          this.activateSpotlightElement(navItems[this._activeNavIndex]);
          return;
        }
        this.applyAndCloseSpotlight();
      }
    });

    this.querySelector('#btn-spotlight-clear')?.addEventListener('click', () => {
      if (spotlightInput) spotlightInput.value = '';
      this._committedQuery = '';
      this._activeNavIndex = -1;
      this.syncClearButtonUI();
      this.renderSpotlightSuggestions();
      this.focusSpotlightInput();
    });

    // Click inside Spotlight token strip / suggestions / advanced quick chips
    this.addEventListener('click', (e) => {
      const tokenRemove = e.target.closest('.spotlight-token-remove');
      if (tokenRemove) {
        const key = tokenRemove.dataset.type;
        if (key) {
          this.clearFilter(key);
          this.focusSpotlightInput();
        }
        return;
      }

      const navActionEl = e.target.closest('[data-spotlight-action]');
      if (navActionEl) {
        this.activateSpotlightElement(navActionEl);
        return;
      }

      const chipBtn = e.target.closest('.mobile-filter-chips .mobile-option-chip');
      if (chipBtn) {
        const picker = chipBtn.closest('.mobile-filter-chips');
        const inputId = picker?.dataset.inputId;
        const inputEl = inputId ? this.querySelector(`#${inputId}`) : null;
        if (!inputEl) return;

        const val = chipBtn.dataset.value || '';
        inputEl.value = (inputEl.value.trim() === val) ? '' : val;
        this.syncFilterChipsSelection(inputId);
        this.renderSpotlightTokens();
        this.triggerSearch();
      }
    });

    // Sync structured inputs -> chips & Spotlight tokens
    ['search-currency', 'search-kind', 'search-method', 'search-owner'].forEach((id) => {
      this.querySelector(`#${id}`)?.addEventListener('input', () => {
        this.syncFilterChipsSelection(id);
        this.renderSpotlightTokens();
      });
    });

    // Enter key triggers search inside advanced/classic text inputs (guard CJK IME composition)
    this.querySelector('#spotlight-advanced-panel')?.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        this.applyAndCloseSpotlight();
      }
    });

    // Detect manual date typing and update period state
    this.querySelector('#search-date')?.addEventListener('input', (e) => {
      const val = (e.target?.value || '').trim();
      this.activePeriod = val === '' ? 'all' : 'custom';
      this.updateMonthLabel();
      this.updatePillUI();
      this.renderSpotlightTokens();
      this.emitSearchStateChanged();
    });

    const searchPriceInput = this.querySelector('#search-price');
    searchPriceInput?.addEventListener('input', () => {
      formatInputElementWithCommas(searchPriceInput);
      this.renderSpotlightTokens();
    });

    this.querySelector('#search-memo')?.addEventListener('input', () => {
      this.renderSpotlightTokens();
    });

    // Classic Desktop active filter chips dismiss handler
    this.querySelector('#active-chips-bar')?.addEventListener('click', (e) => {
      const chipClose = e.target.closest('.btn-chip-remove');
      if (chipClose?.dataset.type) {
        this.clearFilter(chipClose.dataset.type);
      }
    });
  }

  onSpotlightOpen() {
    this._activeNavIndex = -1;
    const spotlightInput = this.querySelector('#spotlight-input');
    if (spotlightInput) {
      spotlightInput.value = this._committedQuery || '';
    }
    const body = this.querySelector('.spotlight-body');
    if (body) body.scrollTop = 0;

    this.syncClearButtonUI();
    this.syncSpotlightScopeUI();
    this.syncDateRangePanelUI();
    this.syncAdvancedPanelUI();
    this.renderSpotlightTokens();
    this.renderSpotlightSuggestions();
    this.focusSpotlightInput(true);
  }

  focusSpotlightInput(moveCursorToEnd = false) {
    const spotlightInput = this.querySelector('#spotlight-input');
    if (!spotlightInput || typeof spotlightInput.focus !== 'function') return;
    setTimeout(() => {
      try {
        spotlightInput.focus({ preventScroll: true });
        if (moveCursorToEnd && typeof spotlightInput.setSelectionRange === 'function') {
          const len = spotlightInput.value.length;
          spotlightInput.setSelectionRange(len, len);
        }
      } catch (_) {}
    }, 35);
  }

  syncClearButtonUI() {
    const spotlightInput = this.querySelector('#spotlight-input');
    const clearBtn = this.querySelector('#btn-spotlight-clear');
    if (!clearBtn) return;
    const hasVal = Boolean(spotlightInput?.value);
    clearBtn.style.display = hasVal ? 'inline-flex' : 'none';
  }

  syncAdvancedPanelUI() {
    const panel = this.querySelector('#spotlight-advanced-panel');
    const toggleBtn = this.querySelector('#btn-spotlight-advanced');
    if (panel) {
      panel.classList.toggle('is-open', this._isAdvancedOpen);
    }
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', String(this._isAdvancedOpen));
      toggleBtn.textContent = this._isAdvancedOpen ? '상세 필터 ▲' : '상세 필터 ▾';
    }
  }

  syncSpotlightScopeUI() {
    this.querySelector('#btn-spotlight-all-period')?.classList.toggle('active', this.activePeriod === 'all');
    this.querySelector('#btn-spotlight-custom-period')?.classList.toggle('active', this.activePeriod === 'custom');

    const summaryEl = this.querySelector('#spotlight-scope-summary');
    if (summaryEl) {
      if (this.activePeriod === 'all') {
        summaryEl.textContent = '전체 기간';
      } else if (this.activePeriod === 'custom') {
        const customRange = this.querySelector('#search-date')?.value.trim();
        if (customRange) {
          const parts = customRange.split(/\s+/).filter(Boolean);
          summaryEl.textContent = parts.length >= 2 && parts[0] === parts[1]
            ? parts[0]
            : (parts.length >= 2 ? `${parts[0]} ~ ${parts[1]}` : customRange);
        } else {
          summaryEl.textContent = '직접 지정';
        }
      } else {
        summaryEl.textContent = `${this.currentYear}년 ${this.currentMonth}월`;
      }
    }
  }

  populateCustomDateInputsFromFilter() {
    const raw = normalizeDateRangeValue(this.querySelector('#search-date')?.value.trim() || '');
    const parts = raw ? raw.split(/\s+/).filter(Boolean) : [];
    this._draftStartDate = parts[0] || '';
    this._draftEndDate = parts[1] || parts[0] || '';
    this.syncCustomDateTriggerLabels();
  }

  syncCustomDateTriggerLabels() {
    const startBtn = this.querySelector('#spotlight-date-start');
    const endBtn = this.querySelector('#spotlight-date-end');
    if (startBtn) {
      startBtn.textContent = this._draftStartDate || '시작일';
      startBtn.classList.toggle('has-value', Boolean(this._draftStartDate));
      startBtn.classList.toggle('is-focused', this._isCalendarOpen && this._activeCalendarTarget === 'start');
      startBtn.setAttribute('aria-expanded', String(this._isCalendarOpen && this._activeCalendarTarget === 'start'));
    }
    if (endBtn) {
      endBtn.textContent = this._draftEndDate || '종료일';
      endBtn.classList.toggle('has-value', Boolean(this._draftEndDate));
      endBtn.classList.toggle('is-focused', this._isCalendarOpen && this._activeCalendarTarget === 'end');
      endBtn.setAttribute('aria-expanded', String(this._isCalendarOpen && this._activeCalendarTarget === 'end'));
    }
  }

  openSpotlightCalendar(target = 'start') {
    this._activeCalendarTarget = target === 'end' ? 'end' : 'start';
    this._calendarViewMode = 'days';
    this._isCalendarOpen = true;

    const focusIso = this._activeCalendarTarget === 'end'
      ? (this._draftEndDate || this._draftStartDate)
      : (this._draftStartDate || this._draftEndDate);
    if (focusIso && /^\d{4}-\d{2}-\d{2}$/.test(focusIso)) {
      this._calYear = Number(focusIso.slice(0, 4));
      this._calMonth = Number(focusIso.slice(5, 7));
    } else {
      const now = new Date();
      this._calYear = now.getFullYear();
      this._calMonth = now.getMonth() + 1;
    }

    this.syncDateRangePanelUI();
    this.renderSpotlightCalendar();
  }

  stepSpotlightCalendarMonth(delta) {
    let m = this._calMonth + delta;
    let y = this._calYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    this._calYear = y;
    this._calMonth = m;
    this.renderSpotlightCalendar();
  }

  selectSpotlightCalendarDay(isoDate) {
    if (!isoDate) return;
    if (this._activeCalendarTarget === 'start') {
      this._draftStartDate = isoDate;
      if (this._draftEndDate && this._draftEndDate < isoDate) {
        this._draftEndDate = isoDate;
      }
      this._activeCalendarTarget = 'end';
    } else {
      this._draftEndDate = isoDate;
      if (this._draftStartDate && isoDate < this._draftStartDate) {
        this._draftEndDate = this._draftStartDate;
        this._draftStartDate = isoDate;
      }
    }
    this.syncCustomDateTriggerLabels();
    this.renderSpotlightCalendar();
  }

  renderSpotlightCalendar() {
    const labelEl = this.querySelector('#cal-month-label');
    const prevBtn = this.querySelector('#cal-prev-month');
    const nextBtn = this.querySelector('#cal-next-month');
    const todayBtn = this.querySelector('#cal-btn-today');
    const weekdaysEl = this.querySelector('#spotlight-calendar-weekdays');
    const gridEl = this.querySelector('#spotlight-calendar-grid');
    const monthGridEl = this.querySelector('#spotlight-cal-month-grid');

    const isMonthMode = this._calendarViewMode === 'months';
    if (labelEl) {
      labelEl.textContent = isMonthMode ? `${this._calYear}년` : `${this._calYear}년 ${this._calMonth}월`;
      labelEl.setAttribute('aria-expanded', String(isMonthMode));
    }
    if (prevBtn) {
      prevBtn.title = isMonthMode ? '이전 연도' : '이전 달';
      prevBtn.setAttribute('aria-label', prevBtn.title);
    }
    if (nextBtn) {
      nextBtn.title = isMonthMode ? '다음 연도' : '다음 달';
      nextBtn.setAttribute('aria-label', nextBtn.title);
    }
    if (todayBtn) {
      todayBtn.textContent = isMonthMode ? '이번 달' : '오늘';
    }
    if (weekdaysEl) {
      weekdaysEl.style.display = isMonthMode ? 'none' : 'grid';
    }
    if (gridEl) {
      gridEl.style.display = isMonthMode ? 'none' : 'grid';
    }
    if (monthGridEl) {
      monthGridEl.style.display = isMonthMode ? 'grid' : 'none';
    }

    const now = new Date();
    if (isMonthMode) {
      if (!monthGridEl) return;
      const curY = now.getFullYear();
      const curM = now.getMonth() + 1;
      monthGridEl.innerHTML = Array.from({ length: 12 }, (_, idx) => {
        const m = idx + 1;
        const isActive = this._calMonth === m;
        const isCurrent = this._calYear === curY && m === curM;
        const cls = ['btn-picker-month', isActive ? 'active' : '', isCurrent ? 'is-current-month' : ''].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-cal-month="${m}">${m}월</button>`;
      }).join('');
      return;
    }

    if (!gridEl) return;
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const year = this._calYear;
    const month = this._calMonth;
    const firstDow = new Date(year, month - 1, 1).getDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(year, month, 0).getDate();
    const prevMonthLastDay = new Date(year, month - 1, 0).getDate();

    const prevMonthNum = month === 1 ? 12 : month - 1;
    const prevYearNum = month === 1 ? year - 1 : year;
    const nextMonthNum = month === 12 ? 1 : month + 1;
    const nextYearNum = month === 12 ? year + 1 : year;

    const toIso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const cells = [];

    for (let i = firstDow - 1; i >= 0; i -= 1) {
      const d = prevMonthLastDay - i;
      cells.push({ iso: toIso(prevYearNum, prevMonthNum, d), dayNum: d, isOtherMonth: true });
    }
    for (let d = 1; d <= daysInMonth; d += 1) {
      cells.push({ iso: toIso(year, month, d), dayNum: d, isOtherMonth: false });
    }
    const trailing = (7 - (cells.length % 7)) % 7;
    for (let d = 1; d <= trailing; d += 1) {
      cells.push({ iso: toIso(nextYearNum, nextMonthNum, d), dayNum: d, isOtherMonth: true });
    }

    const s = this._draftStartDate;
    const e = this._draftEndDate;
    const rangeMin = s && e ? (s <= e ? s : e) : '';
    const rangeMax = s && e ? (s <= e ? e : s) : '';

    gridEl.innerHTML = cells.map((c) => {
      const isStartOrEnd = c.iso === s || c.iso === e;
      const isInRange = Boolean(rangeMin && rangeMax && c.iso > rangeMin && c.iso < rangeMax);
      const isToday = c.iso === todayIso;
      const cls = [
        'btn-picker-day',
        c.isOtherMonth ? 'is-other-month' : '',
        isToday ? 'is-today' : '',
        isInRange ? 'is-in-range' : '',
        isStartOrEnd ? 'active' : ''
      ].filter(Boolean).join(' ');
      return `<button type="button" class="${cls}" data-iso-date="${c.iso}">${c.dayNum}</button>`;
    }).join('');
  }

  syncDateRangePanelUI() {
    const panel = this.querySelector('#spotlight-date-range-panel');
    const btn = this.querySelector('#btn-spotlight-custom-period');
    const calPopover = this.querySelector('#spotlight-calendar-popover');
    if (panel) {
      panel.classList.toggle('is-open', this._isDateRangeOpen);
    }
    if (btn) {
      btn.setAttribute('aria-expanded', String(this._isDateRangeOpen));
    }
    if (calPopover) {
      calPopover.style.display = this._isDateRangeOpen && this._isCalendarOpen ? 'block' : 'none';
    }
    this.syncCustomDateTriggerLabels();
  }

  applyCustomDateRangeFromInputs() {
    const startVal = (this._draftStartDate || '').trim();
    const endVal = (this._draftEndDate || '').trim();

    this._isCalendarOpen = false;
    this._isDateRangeOpen = false;
    this.syncDateRangePanelUI();

    if (!startVal && !endVal) {
      this.applyPeriod('all', true);
      this.focusSpotlightInput();
      return;
    }

    let rangeVal = '';
    if (startVal && endVal) {
      rangeVal = startVal <= endVal ? `${startVal} ${endVal}` : `${endVal} ${startVal}`;
    } else if (startVal) {
      rangeVal = startVal;
    } else {
      rangeVal = `1900-01-01 ${endVal}`;
    }

    this.setDateInputs(rangeVal);
    this.activePeriod = 'custom';
    this.updateMonthLabel();
    this.updatePillUI();
    this.renderSpotlightTokens();
    this.triggerSearch();
    this.focusSpotlightInput();
  }

  applyAndCloseSpotlight() {
    this.commitSpotlightDraftTokens();
    this.triggerSearch();
    if (store.isUnifiedLayout()) {
      store.closeMobileSheets();
    }
  }

  commitSpotlightDraftTokens() {
    const spotlightInput = this.querySelector('#spotlight-input');
    if (!spotlightInput) return;
    const raw = spotlightInput.value.trim();
    if (!raw) {
      this._committedQuery = '';
      return;
    }

    const { filters: parsedFilters, freeText } = parseSpotlightSyntax(raw);
    for (const [key, val] of Object.entries(parsedFilters)) {
      if (key === 'date') {
        this.setDateInputs(val);
        this.activePeriod = val ? 'custom' : 'all';
        this.updateMonthLabel();
        this.updatePillUI();
      } else {
        const input = this.querySelector(`#search-${key}`);
        if (input) input.value = val;
      }
    }
    this._committedQuery = freeText;
    spotlightInput.value = freeText;
    this.syncClearButtonUI();
    this.syncFilterChipsSelection();
    this.renderSpotlightTokens();
  }

  renderSpotlightTokens() {
    const container = this.querySelector('#spotlight-active-tokens');
    if (!container) return;

    const tokenFields = ['currency', 'kind', 'method', 'owner', 'price', 'memo'];
    const tokens = [];
    for (const key of tokenFields) {
      const val = this.querySelector(`#search-${key}`)?.value.trim();
      if (val) {
        tokens.push({ key, label: FIELD_META[key]?.label || key, val, cls: FIELD_META[key]?.badgeCls || '' });
      }
    }
    if (this.activePeriod === 'custom') {
      const dateVal = this.querySelector('#search-date')?.value.trim();
      if (dateVal) {
        const parts = dateVal.split(/\s+/).filter(Boolean);
        const displayDate = parts.length >= 2 && parts[0] === parts[1]
          ? parts[0]
          : (parts.length >= 2 ? `${parts[0]} ~ ${parts[1]}` : dateVal);
        tokens.push({ key: 'date', label: '날짜', val: displayDate, cls: FIELD_META.date.badgeCls });
      }
    }

    container.innerHTML = tokens.map((t) => `
      <span class="spotlight-token ${t.cls}">
        <span class="spotlight-token-text">${t.label}: <strong>${this.escape(t.val)}</strong></span>
        <button type="button" class="spotlight-token-remove" data-type="${t.key}" title="${t.label} 필터 제거" aria-label="${t.label} 필터 제거">&times;</button>
      </span>
    `).join('');
  }

  removeLastActiveToken() {
    const tokenOrder = ['memo', 'price', 'owner', 'method', 'kind', 'currency'];
    if (this.activePeriod === 'custom') tokenOrder.unshift('date');
    for (const key of tokenOrder) {
      const el = this.querySelector(`#search-${key}`);
      if (el && el.value.trim()) {
        this.clearFilter(key);
        return true;
      }
    }
    return false;
  }

  computeSpotlightSuggestions() {
    const spotlightInput = this.querySelector('#spotlight-input');
    const draft = (spotlightInput?.value || '').trim();
    const suggestions = [];

    if (!draft) {
      const quickGroups = [
        { field: 'owner', label: '소유자', list: this.options.owners || [] },
        { field: 'kind', label: '분류', list: this.options.kinds || [] },
        { field: 'currency', label: '통화', list: this.options.currencies || this.options.countries || [] },
        { field: 'method', label: '결제', list: this.options.methods || [] }
      ];
      for (const g of quickGroups) {
        const currentVal = this.querySelector(`#search-${g.field}`)?.value.trim() || '';
        for (const opt of g.list.slice(0, 6)) {
          suggestions.push({
            type: 'chip',
            field: g.field,
            label: g.label,
            value: opt,
            active: opt === currentVal
          });
        }
      }
      return { mode: 'quick-chips', items: suggestions.slice(0, 14) };
    }

    // Use the active comma segment so typing "빵, 차" suggests options for "차"
    const activeSegment = draft.split(',').pop().trim();
    const segmentForMatch = activeSegment || draft;
    const lowerDraft = segmentForMatch.toLowerCase();

    const colonIdx = segmentForMatch.indexOf(':');
    if (colonIdx > 0) {
      const prefix = segmentForMatch.slice(0, colonIdx).toLowerCase();
      const targetField = PREFIX_CATEGORY_MAP[prefix];
      const subQuery = segmentForMatch.slice(colonIdx + 1).trim().toLowerCase();
      if (targetField) {
        const pool = targetField === 'currency'
          ? (this.options.currencies || this.options.countries || [])
          : (this.options[`${targetField}s`] || []);
        const matched = pool
          .filter((opt) => !subQuery || opt.toLowerCase().includes(subQuery))
          .slice(0, 8);
        for (const opt of matched) {
          suggestions.push({
            type: 'add-filter',
            field: targetField,
            label: FIELD_META[targetField]?.label || targetField,
            value: opt
          });
        }
        return { mode: 'autocomplete', items: suggestions };
      }
    }

    // Period command suggestions
    if (this.activePeriod !== 'all' && ('전체'.includes(lowerDraft) || 'all'.includes(lowerDraft))) {
      suggestions.push({ type: 'set-period', period: 'all', label: '기간', value: '전체 기간 검색으로 전환' });
    } else if ('이번'.includes(lowerDraft) || 'today'.includes(lowerDraft) || 'month'.includes(lowerDraft)) {
      suggestions.push({ type: 'set-period', period: 'this-month', label: '기간', value: '이번 달만 보기' });
    } else if ('지난'.includes(lowerDraft)) {
      suggestions.push({ type: 'set-period', period: 'last-month', label: '기간', value: '지난 달 보기' });
    }

    // Numeric amount filter suggestion (skip 8-digit YYYYMMDD date tokens)
    const numMatch = /^(?:>=)?(\d[\d,]*(?:\.\d+)?)$/.exec(segmentForMatch);
    if (numMatch && !/^(19|20)\d{6}$/.test(numMatch[1])) {
      const cleaned = numMatch[1].replace(/,/g, '');
      const formatted = Number(cleaned).toLocaleString();
      suggestions.push({
        type: 'add-filter',
        field: 'price',
        label: '금액',
        value: cleaned,
        displayValue: `${formatted} 이상`
      });
    }

    // Matching categorical options
    const optionPools = [
      { field: 'kind', label: '분류', list: this.options.kinds || [] },
      { field: 'owner', label: '소유자', list: this.options.owners || [] },
      { field: 'method', label: '결제', list: this.options.methods || [] },
      { field: 'currency', label: '통화', list: this.options.currencies || this.options.countries || [] }
    ];

    const ranked = [];
    for (const pool of optionPools) {
      for (const opt of pool.list) {
        const lowerOpt = opt.toLowerCase();
        if (lowerOpt.includes(lowerDraft)) {
          ranked.push({
            score: lowerOpt.startsWith(lowerDraft) ? 0 : 1,
            suggestion: {
              type: 'add-filter',
              field: pool.field,
              label: pool.label,
              value: opt
            }
          });
        }
      }
    }
    ranked.sort((a, b) => a.score - b.score);
    for (const r of ranked.slice(0, 6)) {
      suggestions.push(r.suggestion);
    }

    return { mode: 'autocomplete', items: suggestions.slice(0, 8) };
  }

  renderSpotlightSuggestions() {
    const container = this.querySelector('#spotlight-suggestions-section');
    if (!container) return;

    const { mode, items } = this.computeSpotlightSuggestions();
    if (items.length === 0) {
      container.innerHTML = '';
      container.style.display = 'none';
      return;
    }

    container.style.display = 'block';
    if (mode === 'quick-chips') {
      container.innerHTML = `
        <div class="spotlight-section-header">
          <span class="spotlight-section-title">빠른 필터</span>
          <span class="spotlight-section-hint">탭하여 추가 · 다시 탭하면 해제</span>
        </div>
        <div class="spotlight-quick-chips">
          ${items.map((item) => `
            <button
              type="button"
              class="spotlight-quick-chip ${item.active ? 'active' : ''}"
              data-spotlight-action="toggle-chip"
              data-field="${item.field}"
              data-value="${this.escape(item.value)}"
            >
              <span class="spotlight-chip-cat">${item.label}</span>
              <span class="spotlight-chip-val">${this.escape(item.value)}</span>
            </button>
          `).join('')}
        </div>
      `;
      return;
    }

    container.innerHTML = `
      <div class="spotlight-section-header">
        <span class="spotlight-section-title">추천 필터</span>
      </div>
      <div class="spotlight-suggestion-list" role="listbox" aria-label="추천 검색 필터">
        ${items.map((item) => `
          <button
            type="button"
            class="spotlight-suggestion-row"
            data-spotlight-nav
            data-spotlight-action="${item.type}"
            data-field="${item.field || ''}"
            data-period="${item.period || ''}"
            data-value="${this.escape(item.value)}"
          >
            <span class="spotlight-row-badge">${item.label}</span>
            <span class="spotlight-row-text">${this.escape(item.displayValue || item.value)}</span>
            <span class="spotlight-row-action">필터 추가 ↵</span>
          </button>
        `).join('')}
      </div>
    `;
  }

  getSpotlightNavItems() {
    return Array.from(this.querySelectorAll('[data-spotlight-nav]'));
  }

  moveSpotlightNav(delta) {
    const items = this.getSpotlightNavItems();
    if (items.length === 0) {
      this._activeNavIndex = -1;
      return;
    }
    this._activeNavIndex = (this._activeNavIndex + delta + items.length) % items.length;
    items.forEach((el, idx) => el.classList.toggle('is-active', idx === this._activeNavIndex));
    items[this._activeNavIndex]?.scrollIntoView?.({ block: 'nearest' });
  }

  activateSpotlightElement(el) {
    if (!el) return;
    const action = el.dataset.spotlightAction;

    if (action === 'set-period') {
      const period = el.dataset.period || 'all';
      const spotlightInput = this.querySelector('#spotlight-input');
      if (spotlightInput) spotlightInput.value = '';
      this.syncClearButtonUI();
      this.applyPeriod(period, true);
      this.renderSpotlightSuggestions();
      this.focusSpotlightInput();
      return;
    }

    if (action === 'add-filter' || action === 'toggle-chip') {
      const field = el.dataset.field;
      const val = el.dataset.value || '';
      const inputEl = this.querySelector(`#search-${field}`);
      if (!inputEl) return;

      if (action === 'toggle-chip' && inputEl.value.trim() === val) {
        inputEl.value = '';
      } else {
        inputEl.value = val;
      }

      if (action === 'add-filter') {
        const spotlightInput = this.querySelector('#spotlight-input');
        if (spotlightInput) {
          const segments = spotlightInput.value.split(',');
          if (segments.length > 1) {
            segments.pop();
            spotlightInput.value = segments.map((s) => s.trim()).filter(Boolean).join(', ');
          } else {
            spotlightInput.value = '';
          }
          this._committedQuery = spotlightInput.value.trim();
        }
        this.syncClearButtonUI();
      }

      this._activeNavIndex = -1;
      this.syncFilterChipsSelection();
      this.renderSpotlightTokens();
      this.triggerSearch();
      this.renderSpotlightSuggestions();
      this.focusSpotlightInput();
    }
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
    this.renderSpotlightTokens();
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
    this.renderSpotlightTokens();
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

      picker.innerHTML = items.map((opt) => `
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
      ['search-currency', 'search-kind', 'search-method', 'search-owner'].forEach((id) => this.syncFilterChipsSelection(id));
      return;
    }
    const inputEl = this.querySelector(`#${inputId}`);
    const picker = this.querySelector(`.mobile-filter-chips[data-input-id="${inputId}"]`);
    if (!inputEl || !picker) return;
    const val = inputEl.value.trim();
    picker.querySelectorAll('.mobile-option-chip').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.value === val);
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
    this.syncSpotlightScopeUI();
  }

  updatePillUI() {
    this.querySelectorAll('.btn-period-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.period === this.activePeriod);
    });
    const allBtn = this.querySelector('#btn-search-all-period');
    if (allBtn) {
      allBtn.classList.toggle('active', this.activePeriod === 'all');
    }
    this.syncSpotlightScopeUI();
  }

  getFilters() {
    const currVal = this.querySelector('#search-currency')?.value.trim() || this.querySelector('#search-country')?.value.trim() || '';
    return {
      query: this._committedQuery || '',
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
    if (type === 'query') {
      this._committedQuery = value || '';
      const spotlightInput = this.querySelector('#spotlight-input');
      if (spotlightInput) spotlightInput.value = this._committedQuery;
    } else if (type === 'date') {
      const normalized = normalizeDateRangeValue(value || '');
      this.setDateInputs(normalized);
      this.activePeriod = normalized ? 'custom' : 'all';
      this.updateMonthLabel();
      this.updatePillUI();
    } else {
      const targetType = (type === 'country') ? 'currency' : type;
      const input = this.querySelector(`#search-${targetType}`) || this.querySelector(`#search-${type}`);
      if (input) input.value = value;
    }
    this.syncClearButtonUI();
    this.syncFilterChipsSelection();
    this.renderSpotlightTokens();
    this.renderActiveChips();
    this.triggerSearch();
  }

  clearFilter(type) {
    if (type === 'query') {
      this._committedQuery = '';
      const spotlightInput = this.querySelector('#spotlight-input');
      if (spotlightInput) spotlightInput.value = '';
    } else if (type === 'date') {
      this.applyPeriod('this-month', false);
    } else {
      const targetType = (type === 'country') ? 'currency' : type;
      const input = this.querySelector(`#search-${targetType}`) || this.querySelector(`#search-${type}`);
      if (input) input.value = '';
    }
    this.syncClearButtonUI();
    this.syncFilterChipsSelection();
    this.renderSpotlightTokens();
    this.renderActiveChips();
    this.renderSpotlightSuggestions();
    this.triggerSearch();
  }

  getActiveChips() {
    const labels = {
      query: '검색',
      currency: '통화',
      kind: '분류',
      method: '결제',
      owner: '소유자',
      price: '금액',
      memo: '메모',
      date: '날짜'
    };

    const chips = [];
    if (this._committedQuery && this._committedQuery.trim()) {
      chips.push({ key: 'query', label: labels.query, val: this._committedQuery.trim() });
    }
    for (const key of ['currency', 'kind', 'method', 'owner', 'price', 'memo']) {
      const val = this.querySelector(`#search-${key}`)?.value.trim();
      if (val) {
        chips.push({ key, label: labels[key], val });
      }
    }
    if (this.activePeriod === 'custom') {
      const dateVal = this.querySelector('#search-date')?.value.trim();
      if (dateVal) {
        const parts = dateVal.split(/\s+/).filter(Boolean);
        const displayDate = parts.length >= 2 && parts[0] === parts[1]
          ? parts[0]
          : (parts.length >= 2 ? `${parts[0]} ~ ${parts[1]}` : dateVal);
        chips.push({ key: 'date', label: labels.date, val: displayDate });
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
          ${chips.map((c) => `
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
    this._committedQuery = '';
    const spotlightInput = this.querySelector('#spotlight-input');
    if (spotlightInput) spotlightInput.value = '';
    const inputs = this.querySelectorAll('#spotlight-advanced-panel input[type="text"]');
    inputs.forEach((input) => { input.value = ''; });
    this.syncClearButtonUI();
    this.syncFilterChipsSelection();
    this.renderSpotlightTokens();
    this.renderActiveChips();
    this.renderSpotlightSuggestions();
    store.setChartSelectedKinds(null);
    this.applyPeriod('this-month', true);
  }
}

customElements.define('expense-search', ExpenseSearch);
