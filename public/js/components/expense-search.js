import { store } from '../store.js';
import { escapeHtml, formatInputElementWithCommas, formatNumberWithCommas } from '../utils/format.js';
import {
  buildCalendarMonthCells,
  formatDateWithWeekday,
  getMonthRange,
  getPreviousMonth,
  getTodayLocalDate,
  normalizeDateRangeValue,
  stepYearMonth
} from '../utils/date.js';
import {
  PREFIX_CATEGORY_MAP,
  SPOTLIGHT_FIELD_META,
  computePriceSliderMax,
  computePriceSliderStep,
  countItemsInDateRange,
  countItemsInPriceRange,
  formatCancelStatusLabel,
  formatPriceRangeLabel,
  normalizeCancelStatusValue,
  normalizePriceRangeValue,
  parsePriceRangeBounds,
  parseSpotlightSyntax,
  renderActiveChipsBarHtml,
  snapPriceSliderValue,
  splitFilterOrTerms,
  toggleMultiFilterValue
} from '../utils/spotlight.js';

/**
 * <expense-search>
 * Unified macOS Spotlight command/search modal with quick scope pills & detail filters.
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
    this.searchMatchMode = 'similar'; // 'similar' | 'equivalent'
    this.cancelStatus = ''; // '' | 'unconfirmed' | 'confirmed' | 'all'
    this._periodBeforeQuickUnconfirmed = null;
    this._activeNavIndex = -1;
    this._isAdvancedOpen = false;
    this._isDateRangeOpen = false;
    this._isPriceRangeOpen = true;
    this._priceSliderMax = 0;
    this._draftPriceMin = '';
    this._draftPriceMax = '';
    this._priceApplyTimer = null;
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
        <form class="expense-form search-form" id="search-form">
          <div class="spotlight-bar-wrap">
            <div class="spotlight-input-row">
              <span class="spotlight-search-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="11" cy="11" r="7"></circle>
                  <line x1="16.5" y1="16.5" x2="21" y2="21"></line>
                </svg>
              </span>
              <div class="spotlight-inline-bar" id="spotlight-inline-bar">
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

            <div class="mobile-active-chips-bar spotlight-active-chips-bar" id="spotlight-active-chips-bar" style="display: none;"></div>

            <div class="spotlight-scope-bar">
              <div class="spotlight-scope-pills">
                <button type="button" class="spotlight-scope-pill" id="btn-spotlight-all-period">전체 기간</button>
                <button type="button" class="spotlight-scope-pill" id="btn-spotlight-custom-period" aria-expanded="false">기간 선택</button>
                <button type="button" class="spotlight-scope-pill" id="btn-spotlight-price-range" aria-expanded="true" style="display: none;">금액 구간</button>
                <button type="button" class="spotlight-scope-pill spotlight-unconfirmed-pill" id="btn-spotlight-unconfirmed" aria-pressed="false" title="미확인 취소 항목만 필터링">미확인 취소</button>
                <span class="spotlight-scope-summary" id="spotlight-scope-summary">${this.currentYear}년 ${this.currentMonth}월</span>
              </div>
              <div class="spotlight-scope-actions">
                <button
                  type="button"
                  class="spotlight-match-switch"
                  id="btn-search-match-mode"
                  role="switch"
                  aria-checked="false"
                  aria-label="검색 방식 전환 (유사 / 일치)"
                  data-match-mode="similar"
                  title="검색 방식: 유사(포함) / 일치 전환"
                >
                  <span class="match-switch-opt is-active" data-mode="similar">유사</span>
                  <span class="match-switch-opt" data-mode="equivalent">일치</span>
                </button>
                <button type="button" class="spotlight-advanced-toggle" id="btn-spotlight-advanced" aria-expanded="false">
                  상세 필터 ▾
                </button>
              </div>
            </div>

            <div class="spotlight-date-range-panel" id="spotlight-date-range-panel">
              <div class="spotlight-date-controls-row">
                <div class="spotlight-date-inputs">
                  <button type="button" class="spotlight-date-input" id="spotlight-date-start" data-date-target="start" aria-label="시작 날짜" aria-haspopup="dialog" aria-expanded="false">시작일</button>
                  <span class="spotlight-date-sep" aria-hidden="true">~</span>
                  <button type="button" class="spotlight-date-input" id="spotlight-date-end" data-date-target="end" aria-label="종료 날짜" aria-haspopup="dialog" aria-expanded="false">종료일</button>
                </div>
                <span class="spotlight-range-count-badge" id="spotlight-date-range-count" aria-live="polite" style="display: none;"></span>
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

            <div class="spotlight-price-range-panel" id="spotlight-price-range-panel">
              <div class="spotlight-price-controls-row">
                <div class="spotlight-price-inputs">
                  <input type="text" inputmode="numeric" class="spotlight-price-input" id="spotlight-price-min-input" placeholder="최소 (0)" aria-label="최소 금액" />
                  <span class="spotlight-date-sep" aria-hidden="true">~</span>
                  <input type="text" inputmode="numeric" class="spotlight-price-input" id="spotlight-price-max-input" placeholder="최대" aria-label="최대 금액" />
                </div>
              </div>
              <div class="spotlight-price-slider-wrap">
                <div class="dual-range-slider" id="spotlight-price-slider">
                  <div class="dual-range-track">
                    <div class="dual-range-fill" id="spotlight-price-slider-fill"></div>
                  </div>
                  <input type="range" class="dual-range-input is-min" id="spotlight-price-range-min" min="0" max="0" step="1" value="0" aria-label="최소 금액 슬라이더" />
                  <input type="range" class="dual-range-input is-max" id="spotlight-price-range-max" min="0" max="0" step="1" value="0" aria-label="최대 금액 슬라이더" />
                </div>
                <div class="spotlight-price-bounds-meta">
                  <span id="spotlight-price-bound-min">0</span>
                  <span class="spotlight-range-count-badge" id="spotlight-price-range-count" aria-live="polite"></span>
                  <span id="spotlight-price-bound-max">0</span>
                </div>
              </div>
            </div>
          </div>

          <div class="mobile-sheet-body spotlight-body">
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
              <div class="field-cell col-cancel-status">
                <label class="field-label">취소 확인</label>
                <div class="mobile-chip-picker cancel-status-chips" id="search-chips-cancel-status">
                  <button type="button" class="mobile-option-chip active" data-cancel-status="">전체</button>
                  <button type="button" class="mobile-option-chip" data-cancel-status="unconfirmed">미확인</button>
                  <button type="button" class="mobile-option-chip" data-cancel-status="confirmed">확인 완료</button>
                  <button type="button" class="mobile-option-chip" data-cancel-status="all">취소 전체</button>
                </div>
              </div>
            </div>

            <div class="spotlight-suggestions-section" id="spotlight-suggestions-section"></div>
          </div>

          <div class="mobile-sheet-footer spotlight-footer">
            <span class="spotlight-kbd-hints" aria-hidden="true">
              <kbd>↑↓</kbd> 이동 · <kbd>↵</kbd> 적용 · <kbd>ESC</kbd> 닫기
            </span>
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
      }),
      store.subscribe('items', (items) => {
        this.syncPriceSliderBoundsFromItems(items);
        if (this._isDateRangeOpen) this.updateDateRangeCountPreview();
      }),
      store.subscribe('chartSelectedKinds', () => {
        this.renderSpotlightTokens();
      }),
      store.subscribe('chartSelectedDate', () => {
        this.renderSpotlightTokens();
      })
    );
    this.applyPeriod('this-month', false);
  }

  disconnectedCallback() {
    clearTimeout(this._priceApplyTimer);
    this._priceApplyTimer = null;
    this._unsubs.forEach((unsub) => unsub());
    this._unsubs = [];
  }

  bindEvents() {
    this.bindCalendarAndScopeEvents();
    this.bindInputAndChipEvents();
  }

  bindCalendarAndScopeEvents() {
    this.querySelector('#btn-search-all-period')?.addEventListener('click', () => {
      if (this.activePeriod === 'all') {
        this.setYearMonth(this.currentYear, this.currentMonth, false);
      } else {
        this.applyPeriod('all', false);
      }
    });

    this.querySelector('#btn-spotlight-all-period')?.addEventListener('click', () => {
      this._isDateRangeOpen = false;
      this._isCalendarOpen = false;
      this.syncDateRangePanelUI();
      this.applyPeriod(this.activePeriod === 'all' ? 'this-month' : 'all', true);
      this.focusSpotlightInput();
    });

    this.querySelector('#btn-spotlight-unconfirmed')?.addEventListener('click', () => {
      this.toggleQuickUnconfirmedFilter();
      this.focusSpotlightInput();
    });

    this.querySelector('#btn-spotlight-custom-period')?.addEventListener('click', () => {
      this._isDateRangeOpen = true;
      this._isPriceRangeOpen = false;
      this.populateCustomDateInputsFromFilter();
      this.openSpotlightCalendar('start');
      this.syncDateRangePanelUI();
      this.syncPriceRangePanelUI();
    });

    this.querySelector('#btn-spotlight-price-range')?.addEventListener('click', () => {
      this._isPriceRangeOpen = true;
      this._isDateRangeOpen = false;
      this._isCalendarOpen = false;
      this.populatePriceRangeInputsFromFilter();
      this.syncDateRangePanelUI();
      this.syncPriceRangePanelUI();
    });

    this.querySelector('#spotlight-price-range-min')?.addEventListener('input', () => this.handlePriceSliderInput('min'));
    this.querySelector('#spotlight-price-range-max')?.addEventListener('input', () => this.handlePriceSliderInput('max'));
    this.querySelector('#spotlight-price-range-min')?.addEventListener('change', () => this.applyPriceRangeFromInputs({ focusInput: false }));
    this.querySelector('#spotlight-price-range-max')?.addEventListener('change', () => this.applyPriceRangeFromInputs({ focusInput: false }));
    this.querySelector('#spotlight-price-min-input')?.addEventListener('input', () => this.handlePriceManualInput('min'));
    this.querySelector('#spotlight-price-max-input')?.addEventListener('input', () => this.handlePriceManualInput('max'));
    ['#spotlight-price-min-input', '#spotlight-price-max-input'].forEach((sel) => {
      this.querySelector(sel)?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.applyPriceRangeFromInputs({ focusInput: true });
        }
      });
    });

    ['start', 'end'].forEach((target) => {
      this.querySelector(`#spotlight-date-${target}`)?.addEventListener('click', () => {
        if (this._isCalendarOpen && this._activeCalendarTarget === target) {
          this._isCalendarOpen = false;
          this.syncDateRangePanelUI();
        } else {
          this.openSpotlightCalendar(target);
        }
      });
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
      this.selectSpotlightCalendarDay(getTodayLocalDate(now));
    });

    this.querySelector('#spotlight-cal-month-grid')?.addEventListener('click', (e) => {
      const monthBtn = e.target.closest('[data-cal-month]');
      const monthNum = Number(monthBtn?.dataset.calMonth);
      if (monthNum >= 1 && monthNum <= 12) {
        this._calMonth = monthNum;
        this._calendarViewMode = 'days';
        this.renderSpotlightCalendar();
      }
    });

    this.querySelector('#spotlight-calendar-grid')?.addEventListener('click', (e) => {
      const dayBtn = e.target.closest('.btn-picker-day[data-iso-date]');
      if (dayBtn) this.selectSpotlightCalendarDay(dayBtn.dataset.isoDate);
    });

    this.querySelector('#btn-search-match-mode')?.addEventListener('click', (e) => {
      const optEl = e.target?.closest?.('[data-mode]');
      if (optEl && optEl.dataset.mode && optEl.dataset.mode !== this.searchMatchMode) {
        this.setSearchMatchMode(optEl.dataset.mode, true);
      } else {
        this.toggleSearchMatchMode(true);
      }
      this.focusSpotlightInput();
    });

    this.querySelector('#btn-spotlight-advanced')?.addEventListener('click', () => {
      this._isAdvancedOpen = !this._isAdvancedOpen;
      this.syncAdvancedPanelUI();
      if (this._isAdvancedOpen) {
        const body = this.querySelector('.spotlight-body');
        if (body) body.scrollTop = 0;
      }
    });
  }

  bindInputAndChipEvents() {
    this.querySelector('#search-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.applyAndCloseSpotlight();
    });

    this.querySelector('#btn-close-search-sheet')?.addEventListener('click', () => store.closeMobileSheets());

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
        if (this.removeLastActiveToken()) e.preventDefault();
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

    this.addEventListener('click', (e) => {
      const chipRemove = e.target.closest('#spotlight-active-chips-bar .btn-chip-remove');
      if (chipRemove) {
        const key = chipRemove.dataset.type;
        if (key === 'chartKinds') store.setChartSelectedKinds(null);
        else if (key === 'chartDate') store.setChartSelectedDate(null);
        else if (key) {
          this.clearFilter(key);
          this.focusSpotlightInput();
        }
        return;
      }

      if (e.target.closest('#btn-spotlight-clear-all-chips')) {
        this.resetFilters();
        this.focusSpotlightInput();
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
        inputEl.value = toggleMultiFilterValue(inputEl.value, val);
        if (inputId === 'search-kind') store.setChartSelectedKinds(null);
        this.syncFilterChipsSelection(inputId);
        this.renderSpotlightTokens();
        this.renderSpotlightSuggestions();
        this.triggerSearch();
      }
    });

    ['search-currency', 'search-kind', 'search-method', 'search-owner'].forEach((id) => {
      this.querySelector(`#${id}`)?.addEventListener('input', () => {
        this.syncFilterChipsSelection(id);
        this.renderSpotlightTokens();
      });
    });

    this.querySelector('#spotlight-advanced-panel')?.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        this.applyAndCloseSpotlight();
      }
    });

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

    this.querySelector('#search-chips-cancel-status')?.addEventListener('click', (e) => {
      const chipBtn = e.target.closest('.mobile-option-chip');
      if (!chipBtn) return;
      this.cancelStatus = normalizeCancelStatusValue(chipBtn.dataset.cancelStatus || '');
      this._isPriceRangeOpen = false;
    this.syncCancelStatusUI();
      this.renderSpotlightTokens();
      this.renderSpotlightSuggestions();
      this.triggerSearch();
    });
  }

  syncCancelStatusUI() {
    const container = this.querySelector('#search-chips-cancel-status');
    if (container) {
      container.querySelectorAll('.mobile-option-chip').forEach((btn) => {
        const val = btn.dataset.cancelStatus || '';
        btn.classList.toggle('active', val === (this.cancelStatus || ''));
      });
    }
    const quickBtn = this.querySelector('#btn-spotlight-unconfirmed');
    if (quickBtn) {
      const isUnconfirmed = this.cancelStatus === 'unconfirmed';
      quickBtn.classList.toggle('active', isUnconfirmed);
      quickBtn.setAttribute('aria-pressed', String(isUnconfirmed));
    }
  }

  capturePeriodSnapshot() {
    return {
      activePeriod: this.activePeriod,
      currentYear: this.currentYear,
      currentMonth: this.currentMonth,
      dateValue: this.querySelector('#search-date')?.value || ''
    };
  }

  applyPeriodSnapshot(snapshot) {
    if (!snapshot) return;
    if (snapshot.activePeriod === 'month') {
      this.setYearMonth(snapshot.currentYear, snapshot.currentMonth, false);
    } else if (snapshot.activePeriod === 'custom') {
      this.setDateInputs(snapshot.dateValue || '');
      this.activePeriod = 'custom';
      this.updateMonthLabel();
      this.updatePillUI();
      this.renderSpotlightTokens();
      this.emitSearchStateChanged();
    } else {
      this.applyPeriod(snapshot.activePeriod || 'this-month', false);
    }
  }

  restorePeriodBeforeQuickUnconfirmed() {
    const prev = this._periodBeforeQuickUnconfirmed;
    this._periodBeforeQuickUnconfirmed = null;
    this.applyPeriodSnapshot(prev);
  }

  toggleQuickUnconfirmedFilter() {
    if (this.cancelStatus === 'unconfirmed') {
      this.clearFilter('cancelStatus');
    } else {
      this._periodBeforeQuickUnconfirmed = this.capturePeriodSnapshot();
      this.applyPeriod('all', false);
      store.setChartSelectedDate(null);
      this.setFilter('cancelStatus', 'unconfirmed');
    }
  }

  onSpotlightOpen() {
    this._activeNavIndex = -1;
    const spotlightInput = this.querySelector('#spotlight-input');
    if (spotlightInput) spotlightInput.value = this._committedQuery || '';
    const body = this.querySelector('.spotlight-body');
    if (body) body.scrollTop = 0;

    this.syncClearButtonUI();
    this.syncSearchMatchModeUI();
    this.syncSpotlightScopeUI();
    this._isDateRangeOpen = false;
    this._isCalendarOpen = false;
    this._isPriceRangeOpen = true;
    this.populatePriceRangeInputsFromFilter();
    this.syncDateRangePanelUI();
    this.syncPriceRangePanelUI();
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
    if (clearBtn) {
      clearBtn.style.display = spotlightInput?.value ? 'inline-flex' : 'none';
    }
  }

  syncSearchMatchModeUI() {
    const btn = this.querySelector('#btn-search-match-mode');
    if (!btn) return;
    const isEquivalent = this.searchMatchMode === 'equivalent';
    btn.dataset.matchMode = this.searchMatchMode;
    btn.setAttribute('aria-checked', String(isEquivalent));
    btn.classList.toggle('is-equivalent', isEquivalent);
    btn.querySelectorAll?.('.match-switch-opt').forEach((opt) => {
      opt.classList.toggle('is-active', opt.dataset.mode === this.searchMatchMode);
    });
  }

  setSearchMatchMode(mode, trigger = true) {
    this.searchMatchMode = mode === 'equivalent' ? 'equivalent' : 'similar';
    this.syncSearchMatchModeUI();
    this.renderSpotlightTokens();
    this.renderActiveChips();
    if (trigger) this.triggerSearch();
  }

  toggleSearchMatchMode(trigger = true) {
    this.setSearchMatchMode(this.searchMatchMode === 'equivalent' ? 'similar' : 'equivalent', trigger);
  }

  syncAdvancedPanelUI() {
    const panel = this.querySelector('#spotlight-advanced-panel');
    const toggleBtn = this.querySelector('#btn-spotlight-advanced');
    if (panel) panel.classList.toggle('is-open', this._isAdvancedOpen);
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', String(this._isAdvancedOpen));
      toggleBtn.textContent = this._isAdvancedOpen ? '상세 필터 ▲' : '상세 필터 ▾';
    }
  }

  syncSpotlightScopeUI() {
    this.querySelector('#btn-spotlight-all-period')?.classList.toggle('active', this.activePeriod === 'all');
    this.querySelector('#btn-spotlight-custom-period')?.classList.toggle('active', Boolean(this._isDateRangeOpen || this.activePeriod === 'custom'));

    const summaryEl = this.querySelector('#spotlight-scope-summary');
    if (!summaryEl) return;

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

  populateCustomDateInputsFromFilter() {
    const raw = normalizeDateRangeValue(this.querySelector('#search-date')?.value.trim() || '');
    const parts = raw ? raw.split(/\s+/).filter(Boolean) : [];
    this._draftStartDate = parts[0] || '';
    this._draftEndDate = parts[1] || parts[0] || '';
    this.syncCustomDateTriggerLabels();
  }

  syncCustomDateTriggerLabels() {
    const configs = [
      { id: '#spotlight-date-start', target: 'start', val: this._draftStartDate, placeholder: '시작일' },
      { id: '#spotlight-date-end', target: 'end', val: this._draftEndDate, placeholder: '종료일' }
    ];
    for (const { id, target, val, placeholder } of configs) {
      const btn = this.querySelector(id);
      if (!btn) continue;
      const focused = this._isCalendarOpen && this._activeCalendarTarget === target;
      btn.textContent = val || placeholder;
      btn.classList.toggle('has-value', Boolean(val));
      btn.classList.toggle('is-focused', focused);
      btn.setAttribute('aria-expanded', String(focused));
    }
    this.updateDateRangeCountPreview();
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
    const next = stepYearMonth(this._calYear, this._calMonth, delta);
    this._calYear = next.year;
    this._calMonth = next.month;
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
    this.applyCustomDateRangeFromInputs({ keepCalendarOpen: true, focusInput: false });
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
    if (todayBtn) todayBtn.textContent = isMonthMode ? '이번 달' : '오늘';
    if (weekdaysEl) weekdaysEl.style.display = isMonthMode ? 'none' : 'grid';
    if (gridEl) gridEl.style.display = isMonthMode ? 'none' : 'grid';
    if (monthGridEl) monthGridEl.style.display = isMonthMode ? 'grid' : 'none';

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
    const todayIso = getTodayLocalDate(now);
    const cells = buildCalendarMonthCells(this._calYear, this._calMonth);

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

  syncRangeToggleButtons() {
    const dateBtn = this.querySelector('#btn-spotlight-custom-period');
    const priceBtn = this.querySelector('#btn-spotlight-price-range');
    const showPriceToggle = Boolean(this._isDateRangeOpen);
    if (dateBtn) dateBtn.style.display = showPriceToggle ? 'none' : '';
    if (priceBtn) priceBtn.style.display = showPriceToggle ? '' : 'none';
  }

  syncDateRangePanelUI() {
    const panel = this.querySelector('#spotlight-date-range-panel');
    const btn = this.querySelector('#btn-spotlight-custom-period');
    const calPopover = this.querySelector('#spotlight-calendar-popover');
    if (panel) panel.classList.toggle('is-open', this._isDateRangeOpen);
    if (btn) {
      btn.setAttribute('aria-expanded', String(this._isDateRangeOpen));
      btn.classList.toggle('active', Boolean(this._isDateRangeOpen || this.activePeriod === 'custom'));
    }
    if (calPopover) calPopover.style.display = this._isDateRangeOpen && this._isCalendarOpen ? 'block' : 'none';
    this.syncCustomDateTriggerLabels();
    this.syncRangeToggleButtons();
  }

  syncPriceSliderBoundsFromItems(items = []) {
    const itemsMax = computePriceSliderMax(items);
    const hasPriceFilter = Boolean(this.querySelector('#search-price')?.value?.trim());
    this._priceSliderMax = hasPriceFilter
      ? Math.max(this._priceSliderMax || 0, itemsMax)
      : itemsMax;
    if (this._isPriceRangeOpen) {
      this.syncPriceRangePanelUI();
    }
  }

  populatePriceRangeInputsFromFilter() {
    const items = store.getState().items || [];
    const itemsMax = computePriceSliderMax(items);
    const raw = this.querySelector('#search-price')?.value?.trim() || '';
    const { min, max } = parsePriceRangeBounds(raw);

    if (!raw || (min === null && max === null)) {
      this._priceSliderMax = itemsMax;
      this._draftPriceMin = '0';
      this._draftPriceMax = itemsMax > 0 ? formatNumberWithCommas(String(itemsMax)) : '0';
    } else {
      const upperBound = Math.max(itemsMax, max !== null ? max : (min || 0), this._priceSliderMax || 0);
      this._priceSliderMax = upperBound;
      this._draftPriceMin = min !== null ? formatNumberWithCommas(String(min)) : '0';
      this._draftPriceMax = max !== null
        ? formatNumberWithCommas(String(max))
        : (upperBound > 0 ? formatNumberWithCommas(String(upperBound)) : '');
    }

    const minInput = this.querySelector('#spotlight-price-min-input');
    const maxInput = this.querySelector('#spotlight-price-max-input');
    if (minInput) minInput.value = this._draftPriceMin;
    if (maxInput) maxInput.value = this._draftPriceMax;
  }

  updateDualRangeFill(minVal, maxVal, sliderMax) {
    const fillEl = this.querySelector('#spotlight-price-slider-fill');
    if (!fillEl) return;
    if (!sliderMax || sliderMax <= 0) {
      fillEl.style.left = '0%';
      fillEl.style.width = '0%';
      return;
    }
    const leftPct = Math.max(0, Math.min(100, (minVal / sliderMax) * 100));
    const rightPct = Math.max(leftPct, Math.min(100, (maxVal / sliderMax) * 100));
    fillEl.style.left = `${leftPct.toFixed(2)}%`;
    fillEl.style.width = `${(rightPct - leftPct).toFixed(2)}%`;
  }

  syncPriceRangePanelUI() {
    const panel = this.querySelector('#spotlight-price-range-panel');
    const btn = this.querySelector('#btn-spotlight-price-range');
    const hasPriceFilter = Boolean(this.querySelector('#search-price')?.value?.trim());
    if (panel) panel.classList.toggle('is-open', this._isPriceRangeOpen);
    if (btn) {
      btn.setAttribute('aria-expanded', String(this._isPriceRangeOpen));
      btn.classList.toggle('active', this._isPriceRangeOpen || hasPriceFilter);
    }
    this.syncRangeToggleButtons();

    const sliderMax = Math.max(0, Number(this._priceSliderMax) || 0);
    const minSlider = this.querySelector('#spotlight-price-range-min');
    const maxSlider = this.querySelector('#spotlight-price-range-max');
    const minInput = this.querySelector('#spotlight-price-min-input');
    const maxInput = this.querySelector('#spotlight-price-max-input');
    const boundMaxEl = this.querySelector('#spotlight-price-bound-max');

    if (boundMaxEl) boundMaxEl.textContent = formatNumberWithCommas(String(sliderMax));

    const parsedMin = Number(String(minInput?.value || '0').replace(/,/g, ''));
    const parsedMax = Number(String(maxInput?.value ?? sliderMax).replace(/,/g, ''));
    const curMin = Number.isFinite(parsedMin) ? Math.max(0, Math.min(sliderMax, parsedMin)) : 0;
    const curMax = Number.isFinite(parsedMax) ? Math.max(curMin, Math.min(sliderMax, parsedMax)) : sliderMax;

    if (minSlider && maxSlider) {
      minSlider.max = String(sliderMax);
      maxSlider.max = String(sliderMax);
      minSlider.step = '1';
      maxSlider.step = '1';
      minSlider.disabled = sliderMax <= 0;
      maxSlider.disabled = sliderMax <= 0;
      minSlider.value = String(curMin);
      maxSlider.value = String(curMax);
      minSlider.style.zIndex = curMin >= sliderMax && sliderMax > 0 ? '4' : '3';
    }
    this.updateDualRangeFill(curMin, curMax, sliderMax);
    this.updatePriceRangeCountPreview(curMin, curMax);
  }

  updatePriceRangeCountPreview(minVal, maxVal) {
    const badge = this.querySelector('#spotlight-price-range-count');
    if (!badge) return;
    const count = countItemsInPriceRange(store.getState().items || [], minVal, maxVal);
    badge.textContent = `${formatNumberWithCommas(String(count))}건`;
  }

  updateDateRangeCountPreview() {
    const badge = this.querySelector('#spotlight-date-range-count');
    if (!badge) return;
    const startVal = (this._draftStartDate || '').trim();
    const endVal = (this._draftEndDate || '').trim();
    if (!startVal && !endVal) {
      badge.textContent = '';
      badge.style.display = 'none';
      return;
    }
    const count = countItemsInDateRange(store.getState().items || [], startVal, endVal);
    badge.textContent = `${formatNumberWithCommas(String(count))}건`;
    badge.style.display = 'inline-flex';
  }

  handlePriceSliderInput(which) {
    const minSlider = this.querySelector('#spotlight-price-range-min');
    const maxSlider = this.querySelector('#spotlight-price-range-max');
    const minInput = this.querySelector('#spotlight-price-min-input');
    const maxInput = this.querySelector('#spotlight-price-max-input');
    if (!minSlider || !maxSlider) return;

    const sliderMax = Math.max(0, Number(this._priceSliderMax) || 0);
    const step = computePriceSliderStep(sliderMax);
    let minVal = which === 'min'
      ? snapPriceSliderValue(minSlider.value, sliderMax, step)
      : (Number(minSlider.value) || 0);
    let maxVal = which === 'max'
      ? snapPriceSliderValue(maxSlider.value, sliderMax, step)
      : (Number(maxSlider.value) || 0);

    if (which === 'min' && minVal > maxVal) {
      minVal = maxVal;
    } else if (which === 'max' && maxVal < minVal) {
      maxVal = minVal;
    }
    minSlider.value = String(minVal);
    maxSlider.value = String(maxVal);

    minSlider.style.zIndex = minVal >= sliderMax && sliderMax > 0 ? '4' : '3';
    if (minInput) minInput.value = formatNumberWithCommas(String(minVal));
    if (maxInput) maxInput.value = formatNumberWithCommas(String(maxVal));
    this.updateDualRangeFill(minVal, maxVal, sliderMax);
    this.updatePriceRangeCountPreview(minVal, maxVal);
    this.schedulePriceRangeApply(180);
  }

  handlePriceManualInput(which) {
    const inputEl = this.querySelector(which === 'min' ? '#spotlight-price-min-input' : '#spotlight-price-max-input');
    if (!inputEl) return;
    formatInputElementWithCommas(inputEl);

    const sliderMax = Math.max(0, Number(this._priceSliderMax) || 0);
    const minSlider = this.querySelector('#spotlight-price-range-min');
    const maxSlider = this.querySelector('#spotlight-price-range-max');
    const minRaw = String(this.querySelector('#spotlight-price-min-input')?.value || '').replace(/,/g, '').trim();
    const maxRaw = String(this.querySelector('#spotlight-price-max-input')?.value || '').replace(/,/g, '').trim();

    const parsedMin = minRaw === '' ? 0 : Number(minRaw);
    const parsedMax = maxRaw === '' ? sliderMax : Number(maxRaw);
    const clampedMin = Number.isFinite(parsedMin) ? Math.max(0, Math.min(sliderMax, parsedMin)) : 0;
    const clampedMax = Number.isFinite(parsedMax) ? Math.max(clampedMin, Math.min(sliderMax, parsedMax)) : sliderMax;

    if (minSlider) minSlider.value = String(clampedMin);
    if (maxSlider) maxSlider.value = String(clampedMax);
    this.updateDualRangeFill(clampedMin, clampedMax, sliderMax);
    this.updatePriceRangeCountPreview(
      minRaw === '' ? null : (Number.isFinite(parsedMin) ? parsedMin : null),
      maxRaw === '' ? null : (Number.isFinite(parsedMax) ? parsedMax : null)
    );
    this.schedulePriceRangeApply(260);
  }

  schedulePriceRangeApply(delayMs = 180) {
    clearTimeout(this._priceApplyTimer);
    this._priceApplyTimer = setTimeout(() => {
      this._priceApplyTimer = null;
      this.applyPriceRangeFromInputs({ focusInput: false });
    }, delayMs);
  }

  applyPriceRangeFromInputs({ focusInput = false } = {}) {
    clearTimeout(this._priceApplyTimer);
    this._priceApplyTimer = null;

    const minRaw = String(this.querySelector('#spotlight-price-min-input')?.value || '').replace(/,/g, '').trim();
    const maxRaw = String(this.querySelector('#spotlight-price-max-input')?.value || '').replace(/,/g, '').trim();
    const currentPriceVal = this.querySelector('#search-price')?.value?.trim() || '';
    const sliderMax = Math.max(0, Number(this._priceSliderMax) || 0);

    this.syncPriceRangePanelUI();

    const minNum = minRaw !== '' ? Number(minRaw) : null;
    const maxNum = maxRaw !== '' ? Number(maxRaw) : null;
    let nextVal = '';
    if (minNum !== null && Number.isFinite(minNum) && maxNum !== null && Number.isFinite(maxNum)) {
      const lo = Math.min(minNum, maxNum);
      const hi = Math.max(minNum, maxNum);
      if (!(lo === 0 && sliderMax > 0 && hi >= sliderMax)) {
        nextVal = `${lo} ${hi}`;
      }
    } else if (minNum !== null && Number.isFinite(minNum)) {
      if (minNum > 0) nextVal = String(minNum);
    } else if (maxNum !== null && Number.isFinite(maxNum)) {
      if (!(sliderMax > 0 && maxNum >= sliderMax)) {
        nextVal = `0 ${maxNum}`;
      }
    }

    if (!nextVal) {
      if (currentPriceVal) this.clearFilter('price');
    } else if (nextVal !== currentPriceVal) {
      this.setFilter('price', nextVal);
    }
    if (focusInput) this.focusSpotlightInput();
  }

  applyCustomDateRangeFromInputs({ keepCalendarOpen = false, focusInput = false } = {}) {
    const startVal = (this._draftStartDate || '').trim();
    const endVal = (this._draftEndDate || '').trim();

    if (!keepCalendarOpen) {
      this._isCalendarOpen = false;
    }
    this.syncDateRangePanelUI();

    if (!startVal && !endVal) {
      this.applyPeriod('all', true);
      if (focusInput) this.focusSpotlightInput();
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

    this._periodBeforeQuickUnconfirmed = null;
    store.setChartSelectedDate(null);
    this.setDateInputs(rangeVal);
    this.activePeriod = 'custom';
    this.updateMonthLabel();
    this.updatePillUI();
    this.renderSpotlightTokens();
    this.triggerSearch();
    if (focusInput) this.focusSpotlightInput();
  }

  applyAndCloseSpotlight() {
    this.commitSpotlightDraftTokens();
    this.triggerSearch();
    store.closeMobileSheets();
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
        store.setChartSelectedDate(null);
        this.setDateInputs(val);
        this.activePeriod = val ? 'custom' : 'all';
        this.updateMonthLabel();
        this.updatePillUI();
      } else if (key === 'cancelStatus') {
        this.cancelStatus = normalizeCancelStatusValue(val);
        this._isPriceRangeOpen = false;
    this.syncCancelStatusUI();
      } else {
        const input = this.querySelector(`#search-${key}`);
        if (input) input.value = val;
        if (key === 'kind') store.setChartSelectedKinds(null);
      }
    }
    this._committedQuery = freeText;
    spotlightInput.value = freeText;
    this.syncClearButtonUI();
    this.syncFilterChipsSelection();
    this.syncPriceRangePanelUI();
    this.renderSpotlightTokens();
  }

  renderSpotlightTokens() {
    const bar = this.querySelector('#spotlight-active-chips-bar');
    if (!bar) return;

    const searchChips = this.getActiveChips();
    const { chartSelectedKinds, chartSelectedDate, chartSelectedDates } = store.getState();
    const chartChips = [];
    if (Array.isArray(chartSelectedKinds)) {
      const kindsVal = chartSelectedKinds.length <= 2
        ? chartSelectedKinds.join(', ')
        : `${chartSelectedKinds.length}개 분류`;
      chartChips.push({ key: 'chartKinds', label: '분류', val: kindsVal });
    }
    if (chartSelectedDate) {
      const dateVal = Array.isArray(chartSelectedDates) && chartSelectedDates.length > 1
        ? chartSelectedDates.map((d) => formatDateWithWeekday(d)).join(', ')
        : formatDateWithWeekday(chartSelectedDate);
      chartChips.push({ key: 'chartDate', label: '날짜', val: dateVal });
    }

    const chips = [...searchChips, ...chartChips];
    if (chips.length === 0) {
      bar.innerHTML = '';
      bar.style.display = 'none';
    } else {
      bar.style.display = 'flex';
      bar.innerHTML = renderActiveChipsBarHtml(chips, 'btn-spotlight-clear-all-chips', (v) => this.escape(v));
    }
  }

  removeLastActiveToken() {
    if (this.activePeriod === 'custom' && this.querySelector('#search-date')?.value.trim()) {
      this.clearFilter('date');
      return true;
    }
    if (this.cancelStatus) {
      this.clearFilter('cancelStatus');
      return true;
    }
    const tokenOrder = ['memo', 'price', 'owner', 'method', 'kind', 'currency'];
    for (const key of tokenOrder) {
      const el = this.querySelector(`#search-${key}`);
      if (el && el.value.trim()) {
        this.clearFilter(key);
        return true;
      }
    }
    return false;
  }

  buildQuickChipSuggestions() {
    const suggestions = [];
    const quickGroups = [
      { field: 'owner', label: '소유자', list: this.options.owners || [] },
      { field: 'kind', label: '분류', list: this.options.kinds || [] },
      { field: 'currency', label: '통화', list: this.options.currencies || this.options.countries || [] },
      { field: 'method', label: '결제', list: this.options.methods || [] }
    ];
    for (const g of quickGroups) {
      const selectedSet = new Set(splitFilterOrTerms(this.querySelector(`#search-${g.field}`)?.value || ''));
      for (const opt of g.list.slice(0, 6)) {
        suggestions.push({
          type: 'chip',
          field: g.field,
          label: g.label,
          value: opt,
          active: selectedSet.has(opt)
        });
      }
    }
    return { mode: 'quick-chips', items: suggestions.slice(0, 14) };
  }

  buildPrefixAutocompleteSuggestions(segment) {
    const colonIdx = segment.indexOf(':');
    if (colonIdx <= 0) return null;
    const prefix = segment.slice(0, colonIdx).toLowerCase();
    const targetField = PREFIX_CATEGORY_MAP[prefix];
    if (!targetField) return null;

    const subQuery = segment.slice(colonIdx + 1).trim().toLowerCase();
    const pool = targetField === 'currency'
      ? (this.options.currencies || this.options.countries || [])
      : (this.options[`${targetField}s`] || []);

    const matched = pool
      .filter((opt) => !subQuery || opt.toLowerCase().includes(subQuery))
      .sort((a, b) => {
        if (!subQuery) return 0;
        const la = a.toLowerCase();
        const lb = b.toLowerCase();
        const sa = la === subQuery ? 0 : (la.startsWith(subQuery) ? 1 : 2);
        const sb = lb === subQuery ? 0 : (lb.startsWith(subQuery) ? 1 : 2);
        return sa - sb;
      })
      .slice(0, 8);

    return {
      mode: 'autocomplete',
      items: matched.map((opt) => ({
        type: 'add-filter',
        field: targetField,
        label: SPOTLIGHT_FIELD_META[targetField]?.label || targetField,
        value: opt
      }))
    };
  }

  buildPeriodSuggestions(lowerDraft) {
    if (this.activePeriod !== 'all' && ('전체'.includes(lowerDraft) || 'all'.includes(lowerDraft))) {
      return [{ type: 'set-period', period: 'all', label: '기간', value: '전체 기간 검색으로 전환' }];
    }
    if ('이번'.includes(lowerDraft) || 'today'.includes(lowerDraft) || 'month'.includes(lowerDraft)) {
      return [{ type: 'set-period', period: 'this-month', label: '기간', value: '이번 달만 보기' }];
    }
    if ('지난'.includes(lowerDraft)) {
      return [{ type: 'set-period', period: 'last-month', label: '기간', value: '지난 달 보기' }];
    }
    return [];
  }

  buildNumericPriceSuggestion(segment) {
    const numMatch = /^(?:>=)?(\d[\d,]*(?:\.\d+)?)$/.exec(segment);
    if (!numMatch || /^(19|20)\d{6}$/.test(numMatch[1])) return [];
    const cleaned = numMatch[1].replace(/,/g, '');
    return [{
      type: 'add-filter',
      field: 'price',
      label: '금액',
      value: cleaned,
      displayValue: `${Number(cleaned).toLocaleString()} 이상`
    }];
  }

  buildRankedCategorySuggestions(lowerDraft) {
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
          const score = lowerOpt === lowerDraft ? 0 : (lowerOpt.startsWith(lowerDraft) ? 1 : 2);
          ranked.push({
            score,
            suggestion: { type: 'add-filter', field: pool.field, label: pool.label, value: opt }
          });
        }
      }
    }
    ranked.sort((a, b) => a.score - b.score);
    return ranked.slice(0, 6).map((r) => r.suggestion);
  }

  computeSpotlightSuggestions() {
    const draft = (this.querySelector('#spotlight-input')?.value || '').trim();
    if (!draft) {
      return this.buildQuickChipSuggestions();
    }

    const activeSegment = draft.split(',').pop().trim();
    const segmentForMatch = activeSegment || draft;
    const prefixResult = this.buildPrefixAutocompleteSuggestions(segmentForMatch);
    if (prefixResult) return prefixResult;

    const lowerDraft = segmentForMatch.toLowerCase();
    const suggestions = [
      ...this.buildPeriodSuggestions(lowerDraft),
      ...this.buildNumericPriceSuggestion(segmentForMatch),
      ...this.buildRankedCategorySuggestions(lowerDraft)
    ];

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

      if (action === 'toggle-chip') {
        inputEl.value = toggleMultiFilterValue(inputEl.value, val);
      } else {
        const existing = splitFilterOrTerms(inputEl.value);
        inputEl.value = existing.includes(val) ? existing.join(', ') : [...existing, val].filter(Boolean).join(', ');
      }
      if (field === 'kind') store.setChartSelectedKinds(null);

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
    return getMonthRange(year, month);
  }

  getPreviousMonth(year, month) {
    return getPreviousMonth(year, month);
  }

  setYearMonth(year, month, trigger = true) {
    const y = Number(year);
    const m = Number(month);
    if (!Number.isInteger(y) || !Number.isInteger(m) || m < 1 || m > 12) return;
    this.currentYear = y;
    this.currentMonth = m;
    this.activePeriod = 'month';

    this.setDateInputs(this.getMonthRange(this.currentYear, this.currentMonth));
    this.updateMonthLabel();
    this.updatePillUI();
    this.renderSpotlightTokens();
    this.emitSearchStateChanged();

    if (trigger) {
      this._periodBeforeQuickUnconfirmed = null;
      store.setChartSelectedDate(null);
      this.triggerSearch();
    }
  }

  navigateMonth(delta) {
    const next = stepYearMonth(this.currentYear, this.currentMonth, delta);
    this.setYearMonth(next.year, next.month, true);
  }

  applyPeriod(period, trigger = true) {
    this.activePeriod = period;
    const now = new Date();

    if (period === 'this-month') {
      this.currentYear = now.getFullYear();
      this.currentMonth = now.getMonth() + 1;
      this.setDateInputs(this.getMonthRange(this.currentYear, this.currentMonth));
    } else if (period === 'last-month') {
      const prev = getPreviousMonth(now.getFullYear(), now.getMonth() + 1);
      this.currentYear = prev.year;
      this.currentMonth = prev.month;
      this.setDateInputs(this.getMonthRange(this.currentYear, this.currentMonth));
    } else if (period === 'all') {
      this.setDateInputs('');
    }

    this.updateMonthLabel();
    this.updatePillUI();
    this.renderSpotlightTokens();
    this.emitSearchStateChanged();

    if (trigger) {
      this._periodBeforeQuickUnconfirmed = null;
      store.setChartSelectedDate(null);
      this.triggerSearch();
    }
  }

  emitSearchStateChanged() {
    this.dispatchEvent(new CustomEvent('search-state-changed', { bubbles: true, composed: true }));
  }

  renderFilterChips() {
    const populateChips = (pickerSel, inputId, list) => {
      const picker = this.querySelector(pickerSel);
      const inputEl = this.querySelector(`#${inputId}`);
      const fieldCell = picker?.closest('.field-cell');
      if (!picker || !fieldCell) return;

      const items = Array.isArray(list) ? list : [];
      const selectedSet = new Set(splitFilterOrTerms(inputEl?.value || ''));
      fieldCell.classList.toggle('mobile-has-filter-chips', items.length > 0);
      if (items.length === 0) {
        picker.innerHTML = '';
        return;
      }

      picker.innerHTML = items.map((opt) => `
        <button type="button" class="mobile-option-chip ${selectedSet.has(opt) ? 'active' : ''}" data-value="${this.escape(opt)}">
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
    const selectedSet = new Set(splitFilterOrTerms(inputEl.value));
    picker.querySelectorAll('.mobile-option-chip').forEach((btn) => {
      btn.classList.toggle('active', selectedSet.has(btn.dataset.value));
    });
  }

  setDateInputs(val) {
    const d = this.querySelector('#search-date');
    if (d) d.value = val;
  }

  updateMonthLabel() {
    this.syncSpotlightScopeUI();
  }

  updatePillUI() {
    const allBtn = this.querySelector('#btn-search-all-period');
    if (allBtn) allBtn.classList.toggle('active', this.activePeriod === 'all');
    this.syncSpotlightScopeUI();
  }

  getFilters() {
    const currVal = this.querySelector('#search-currency')?.value.trim() || '';
    return {
      query: this._committedQuery || '',
      searchMode: this.searchMatchMode || 'similar',
      currency: currVal,
      country: currVal,
      date: this.querySelector('#search-date')?.value.trim() || '',
      kind: this.querySelector('#search-kind')?.value.trim() || '',
      method: this.querySelector('#search-method')?.value.trim() || '',
      owner: this.querySelector('#search-owner')?.value.trim() || '',
      price: this.querySelector('#search-price')?.value.trim() || '',
      memo: this.querySelector('#search-memo')?.value.trim() || '',
      cancelStatus: this.cancelStatus || ''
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
      this._periodBeforeQuickUnconfirmed = null;
      const normalized = normalizeDateRangeValue(value || '');
      this.setDateInputs(normalized);
      this.activePeriod = normalized ? 'custom' : 'all';
      this.updateMonthLabel();
      this.updatePillUI();
      store.setChartSelectedDate(null);
    } else if (type === 'cancelStatus') {
      this.cancelStatus = normalizeCancelStatusValue(value || '');
      this._isPriceRangeOpen = false;
    this.syncCancelStatusUI();
    } else {
      const targetType = (type === 'country') ? 'currency' : type;
      const input = this.querySelector(`#search-${targetType}`) || this.querySelector(`#search-${type}`);
      if (input) input.value = value;
      if (targetType === 'kind') store.setChartSelectedKinds(null);
    }
    this.syncClearButtonUI();
    this.syncFilterChipsSelection();
    this.syncPriceRangePanelUI();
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
      store.setChartSelectedDate(null);
      this.applyPeriod('this-month', false);
    } else if (type === 'cancelStatus') {
      this.cancelStatus = '';
      this._isPriceRangeOpen = false;
    this.syncCancelStatusUI();
      this.restorePeriodBeforeQuickUnconfirmed();
    } else {
      const targetType = (type === 'country') ? 'currency' : type;
      const input = this.querySelector(`#search-${targetType}`) || this.querySelector(`#search-${type}`);
      if (input) input.value = '';
      if (targetType === 'kind') store.setChartSelectedKinds(null);
    }
    this.syncClearButtonUI();
    this.syncFilterChipsSelection();
    this.syncPriceRangePanelUI();
    this.renderSpotlightTokens();
    this.renderActiveChips();
    this.renderSpotlightSuggestions();
    this.triggerSearch();
  }

  getActiveChips() {
    const chips = [];
    if (this._committedQuery && this._committedQuery.trim()) {
      chips.push({ key: 'query', label: SPOTLIGHT_FIELD_META.query.label, val: this._committedQuery.trim() });
    }
    for (const key of ['currency', 'kind', 'method', 'owner', 'price', 'memo']) {
      const val = this.querySelector(`#search-${key}`)?.value.trim();
      if (val) {
        const displayVal = key === 'price' ? formatPriceRangeLabel(val) : val;
        chips.push({ key, label: SPOTLIGHT_FIELD_META[key].label, val: displayVal });
      }
    }
    if (this.cancelStatus) {
      chips.push({ key: 'cancelStatus', label: SPOTLIGHT_FIELD_META.cancelStatus.label, val: formatCancelStatusLabel(this.cancelStatus) });
    }
    if (this.activePeriod === 'custom') {
      const dateVal = this.querySelector('#search-date')?.value.trim();
      if (dateVal) {
        const parts = dateVal.split(/\s+/).filter(Boolean);
        const displayDate = parts.length >= 2 && parts[0] === parts[1]
          ? formatDateWithWeekday(parts[0])
          : (parts.length >= 2
            ? `${formatDateWithWeekday(parts[0])} ~ ${formatDateWithWeekday(parts[1])}`
            : formatDateWithWeekday(dateVal));
        chips.push({ key: 'date', label: SPOTLIGHT_FIELD_META.date.label, val: displayDate });
      }
    }
    return chips;
  }

  renderActiveChips() {
    this.emitSearchStateChanged();
  }

  escape(str) {
    return escapeHtml(str);
  }

  resetFilters() {
    clearTimeout(this._priceApplyTimer);
    this._priceApplyTimer = null;
    this._committedQuery = '';
    this.searchMatchMode = 'similar';
    this.cancelStatus = '';
    this._periodBeforeQuickUnconfirmed = null;
    this.syncCancelStatusUI();
    const spotlightInput = this.querySelector('#spotlight-input');
    if (spotlightInput) spotlightInput.value = '';
    this.querySelectorAll('#spotlight-advanced-panel input[type="text"]').forEach((input) => {
      input.value = '';
    });
    this.populatePriceRangeInputsFromFilter();
    this.syncPriceRangePanelUI();
    this.syncClearButtonUI();
    this.syncSearchMatchModeUI();
    this.syncFilterChipsSelection();
    this.renderSpotlightTokens();
    this.renderActiveChips();
    this.renderSpotlightSuggestions();
    store.setChartSelectedKinds(null);
    store.setChartSelectedDate(null);
    this.applyPeriod('this-month', true);
  }
}

customElements.define('expense-search', ExpenseSearch);
