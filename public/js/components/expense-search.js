import { store } from '../store.js';

/**
 * <expense-search>
 * Single-DOM responsive form for searching expense items with Month & Period navigation,
 * and an interactive Month & Day Calendar picker popover for jumping to any year and month.
 * Emits 'search-items' and updates store filters.
 */
export class ExpenseSearch extends HTMLElement {
  constructor() {
    super();
    const now = new Date();
    this.currentYear = now.getFullYear();
    this.currentMonth = now.getMonth() + 1; // 1-12
    this.activePeriod = 'this-month'; // 'this-month' | 'last-month' | 'all' | 'custom' | 'month'

    // Calendar state
    this.calYear = this.currentYear;
    this.calMonth = this.currentMonth;
    this.isCalendarOpen = false;
    this.calendarView = 'days'; // 'days' | 'months'
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="search-container">
        <!-- Month / Period Navigator Bar -->
        <div class="period-navigator-bar">
          <div class="month-controls">
            <button type="button" class="btn-month-nav" id="btn-prev-month" title="이전 달 (Alt+◀)">◀</button>
            <button type="button" class="month-picker-toggle" id="btn-month-picker" title="달력 / 연월 선택 (클릭하여 달력 열기, Alt+C)">
              <span class="month-label" id="month-label">${this.currentYear}년 ${this.currentMonth}월</span>
              <svg class="month-picker-icon" viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clip-rule="evenodd"/>
              </svg>
            </button>
            <button type="button" class="btn-month-nav" id="btn-next-month" title="다음 달 (Alt+▶)">▶</button>

            <!-- Calendar Popover -->
            <div class="calendar-popover" id="calendar-popover" style="display: none;"></div>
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
            </div>
          </div>
        </form>
      </div>
    `;

    this.bindEvents();
    // Default to this-month filter on initial load
    this.applyPeriod('this-month', false);
  }

  disconnectedCallback() {
    if (this._onDocClick) {
      document.removeEventListener('click', this._onDocClick);
    }
    if (this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown, true);
    }
  }

  bindEvents() {
    // Month navigation
    this.querySelector('#btn-prev-month').addEventListener('click', () => this.navigateMonth(-1));
    this.querySelector('#btn-next-month').addEventListener('click', () => this.navigateMonth(1));

    // Calendar Popover Toggle
    this.querySelector('#btn-month-picker')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleCalendar();
    });

    // Dismiss calendar on click outside
    this._onDocClick = (e) => {
      if (this.isCalendarOpen && !this.contains(e.target)) {
        this.closeCalendar();
      }
    };
    document.addEventListener('click', this._onDocClick);

    // Escape closes calendar first
    this._onKeyDown = (e) => {
      if (e.key === 'Escape' && this.isCalendarOpen) {
        e.stopPropagation();
        this.closeCalendar();
      }
    };
    window.addEventListener('keydown', this._onKeyDown, true);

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

  // =========================================================================
  // Calendar Popover Methods
  // =========================================================================

  toggleCalendar() {
    if (this.isCalendarOpen) {
      this.closeCalendar();
    } else {
      this.openCalendar();
    }
  }

  openCalendar() {
    this.isCalendarOpen = true;
    this.calYear = this.currentYear;
    this.calMonth = this.currentMonth;
    const popover = this.querySelector('#calendar-popover');
    const toggleBtn = this.querySelector('#btn-month-picker');
    if (toggleBtn) toggleBtn.classList.add('active');
    if (popover) {
      popover.style.display = 'block';
      this.renderCalendar();
    }
  }

  closeCalendar() {
    this.isCalendarOpen = false;
    const popover = this.querySelector('#calendar-popover');
    const toggleBtn = this.querySelector('#btn-month-picker');
    if (toggleBtn) toggleBtn.classList.remove('active');
    if (popover) {
      popover.style.display = 'none';
      popover.innerHTML = '';
    }
  }

  renderCalendar() {
    const popover = this.querySelector('#calendar-popover');
    if (!popover || !this.isCalendarOpen) return;

    const now = new Date();
    const todayYear = now.getFullYear();
    const todayMonth = now.getMonth() + 1;
    const todayDate = now.getDate();

    // Year options: from Math.min(2018, this.calYear - 5) to Math.max(2032, this.calYear + 5)
    const minYear = Math.min(2018, this.calYear - 5);
    const maxYear = Math.max(2032, this.calYear + 5);
    let yearOptions = '';
    for (let y = minYear; y <= maxYear; y++) {
      yearOptions += `<option value="${y}" ${y === this.calYear ? 'selected' : ''}>${y}년</option>`;
    }

    let monthOptions = '';
    for (let m = 1; m <= 12; m++) {
      monthOptions += `<option value="${m}" ${m === this.calMonth ? 'selected' : ''}>${m}월</option>`;
    }

    let bodyHtml = '';
    if (this.calendarView === 'days') {
      const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
      const weekdaysHtml = weekdays.map((w, idx) => {
        const cls = idx === 0 ? 'cal-weekday sun' : (idx === 6 ? 'cal-weekday sat' : 'cal-weekday');
        return `<div class="${cls}">${w}</div>`;
      }).join('');

      const firstDayIndex = new Date(this.calYear, this.calMonth - 1, 1).getDay(); // 0 (Sun) - 6 (Sat)
      const daysInMonth = new Date(this.calYear, this.calMonth, 0).getDate();
      const prevMonthLastDay = new Date(this.calYear, this.calMonth - 1, 0).getDate();

      const activeDateFilter = this.querySelector('#search-date')?.value.trim() || '';

      let dayCells = '';

      // Prev month days
      const prevMonthNum = this.calMonth === 1 ? 12 : this.calMonth - 1;
      const prevYearNum = this.calMonth === 1 ? this.calYear - 1 : this.calYear;
      for (let i = firstDayIndex - 1; i >= 0; i--) {
        const d = prevMonthLastDay - i;
        const dStr = `${prevYearNum}-${String(prevMonthNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const dayOfWeek = (firstDayIndex - 1 - i) % 7;
        const colCls = dayOfWeek === 0 ? 'is-sun' : (dayOfWeek === 6 ? 'is-sat' : '');
        dayCells += `<button type="button" class="cal-day-cell cal-day-other ${colCls}" data-year="${prevYearNum}" data-month="${prevMonthNum}" data-day="${d}" data-date="${dStr}">${d}</button>`;
      }

      // Current month days
      for (let d = 1; d <= daysInMonth; d++) {
        const dStr = `${this.calYear}-${String(this.calMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const isToday = (this.calYear === todayYear && this.calMonth === todayMonth && d === todayDate);
        const isSelected = activeDateFilter.includes(dStr);
        const dayOfWeek = new Date(this.calYear, this.calMonth - 1, d).getDay();
        const colCls = dayOfWeek === 0 ? 'is-sun' : (dayOfWeek === 6 ? 'is-sat' : '');

        let cls = 'cal-day-cell cal-day-current';
        if (colCls) cls += ` ${colCls}`;
        if (isToday) cls += ' is-today';
        if (isSelected) cls += ' is-selected';

        dayCells += `<button type="button" class="${cls}" data-year="${this.calYear}" data-month="${this.calMonth}" data-day="${d}" data-date="${dStr}" title="${dStr}">${d}</button>`;
      }

      // Next month days to fill out the last week
      const totalCellsSoFar = firstDayIndex + daysInMonth;
      const remainder = totalCellsSoFar % 7;
      const nextDaysCount = remainder === 0 ? 0 : 7 - remainder;
      const nextMonthNum = this.calMonth === 12 ? 1 : this.calMonth + 1;
      const nextYearNum = this.calMonth === 12 ? this.calYear + 1 : this.calYear;

      for (let d = 1; d <= nextDaysCount; d++) {
        const dStr = `${nextYearNum}-${String(nextMonthNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const dayOfWeek = (totalCellsSoFar + d - 1) % 7;
        const colCls = dayOfWeek === 0 ? 'is-sun' : (dayOfWeek === 6 ? 'is-sat' : '');
        dayCells += `<button type="button" class="cal-day-cell cal-day-other ${colCls}" data-year="${nextYearNum}" data-month="${nextMonthNum}" data-day="${d}" data-date="${dStr}">${d}</button>`;
      }

      bodyHtml = `
        <div class="cal-weekdays">${weekdaysHtml}</div>
        <div class="cal-days-grid">${dayCells}</div>
        <div class="cal-actions">
          <button type="button" class="btn-cal-select-all" id="btn-cal-select-month">
            📅 ${this.calYear}년 ${this.calMonth}월 전체 데이터 조회
          </button>
        </div>
      `;
    } else {
      // Month grid (1..12)
      let monthCells = '';
      for (let m = 1; m <= 12; m++) {
        const isCurrent = (this.calYear === todayYear && m === todayMonth);
        const isSelected = (this.calYear === this.currentYear && m === this.currentMonth);
        let cls = 'cal-month-cell';
        if (isCurrent) cls += ' is-current-month';
        if (isSelected) cls += ' is-selected-month';

        monthCells += `<button type="button" class="${cls}" data-month="${m}">${m}월</button>`;
      }

      bodyHtml = `
        <div class="cal-months-grid">${monthCells}</div>
        <div class="cal-actions">
          <button type="button" class="btn-cal-select-all" id="btn-cal-select-month">
            📅 ${this.calYear}년 ${this.calMonth}월 전체 데이터 조회
          </button>
        </div>
      `;
    }

    popover.innerHTML = `
      <div class="cal-header">
        <button type="button" class="cal-nav-btn" id="cal-prev" title="이전 달">◀</button>
        <div class="cal-select-group">
          <select class="cal-select" id="cal-year-select" title="연도 선택">${yearOptions}</select>
          <select class="cal-select" id="cal-month-select" title="월 선택">${monthOptions}</select>
        </div>
        <button type="button" class="cal-nav-btn" id="cal-next" title="다음 달">▶</button>
        <button type="button" class="cal-btn-today" id="cal-btn-today" title="이번 달로 이동">오늘</button>
      </div>

      <div class="cal-view-switch">
        <button type="button" class="btn-cal-view ${this.calendarView === 'days' ? 'active' : ''}" data-view="days">일별 달력</button>
        <button type="button" class="btn-cal-view ${this.calendarView === 'months' ? 'active' : ''}" data-view="months">월별 선택</button>
      </div>

      <div class="cal-body">
        ${bodyHtml}
      </div>
    `;

    this.bindCalendarEvents();
  }

  bindCalendarEvents() {
    const popover = this.querySelector('#calendar-popover');
    if (!popover) return;

    // Prev / Next buttons inside popover
    popover.querySelector('#cal-prev')?.addEventListener('click', (e) => {
      e.stopPropagation();
      let m = this.calMonth - 1;
      let y = this.calYear;
      if (m < 1) {
        m = 12;
        y -= 1;
      }
      this.calMonth = m;
      this.calYear = y;
      this.renderCalendar();
    });

    popover.querySelector('#cal-next')?.addEventListener('click', (e) => {
      e.stopPropagation();
      let m = this.calMonth + 1;
      let y = this.calYear;
      if (m > 12) {
        m = 1;
        y += 1;
      }
      this.calMonth = m;
      this.calYear = y;
      this.renderCalendar();
    });

    // Year select
    popover.querySelector('#cal-year-select')?.addEventListener('change', (e) => {
      e.stopPropagation();
      this.calYear = Number(e.target.value);
      this.renderCalendar();
    });

    // Month select
    popover.querySelector('#cal-month-select')?.addEventListener('change', (e) => {
      e.stopPropagation();
      this.calMonth = Number(e.target.value);
      this.renderCalendar();
    });

    // Today button
    popover.querySelector('#cal-btn-today')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.applyPeriod('this-month', true);
      this.closeCalendar();
    });

    // View switch (days vs months)
    popover.querySelectorAll('.btn-cal-view').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const view = btn.dataset.view;
        if (view) {
          this.calendarView = view;
          this.renderCalendar();
        }
      });
    });

    // Select entire month button
    popover.querySelector('#btn-cal-select-month')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.selectMonthAndGo(this.calYear, this.calMonth);
    });

    // Click day cell
    popover.querySelectorAll('.cal-day-cell').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const y = Number(btn.dataset.year);
        const m = Number(btn.dataset.month);
        const dateStr = btn.dataset.date;
        this.selectDateAndGo(y, m, dateStr);
      });
    });

    // Click month cell in months view
    popover.querySelectorAll('.cal-month-cell').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const m = Number(btn.dataset.month);
        this.selectMonthAndGo(this.calYear, m);
      });
    });
  }

  selectMonthAndGo(year, month) {
    this.currentYear = year;
    this.currentMonth = month;
    this.calYear = year;
    this.calMonth = month;

    const now = new Date();
    const isThisMonth = (year === now.getFullYear() && month === now.getMonth() + 1);
    let isLastMonth = false;
    let lm = now.getMonth();
    let ly = now.getFullYear();
    if (lm === 0) {
      lm = 12;
      ly -= 1;
    }
    if (year === ly && month === lm) isLastMonth = true;

    this.activePeriod = isThisMonth ? 'this-month' : (isLastMonth ? 'last-month' : 'month');
    const range = this.getMonthRange(this.currentYear, this.currentMonth);
    this.setDateInputs(range);
    this.updateMonthLabel();
    this.updatePillUI();
    this.triggerSearch();
    this.closeCalendar();
  }

  selectDateAndGo(year, month, dateStr) {
    this.currentYear = year;
    this.currentMonth = month;
    this.calYear = year;
    this.calMonth = month;
    this.activePeriod = 'custom';

    // Set search date to single day range: "YYYY-MM-DD YYYY-MM-DD"
    this.setDateInputs(`${dateStr} ${dateStr}`);
    this.updateMonthLabel();
    this.updatePillUI();
    this.triggerSearch();
    this.closeCalendar();
  }

  // =========================================================================
  // Month Navigator & Filters
  // =========================================================================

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
    this.calYear = newYear;
    this.calMonth = newMonth;

    const now = new Date();
    const isThisMonth = (newYear === now.getFullYear() && newMonth === now.getMonth() + 1);
    let isLastMonth = false;
    let lm = now.getMonth();
    let ly = now.getFullYear();
    if (lm === 0) {
      lm = 12;
      ly -= 1;
    }
    if (newYear === ly && newMonth === lm) isLastMonth = true;

    this.activePeriod = isThisMonth ? 'this-month' : (isLastMonth ? 'last-month' : 'month');

    const range = this.getMonthRange(this.currentYear, this.currentMonth);
    this.setDateInputs(range);
    this.updateMonthLabel();
    this.updatePillUI();
    if (this.isCalendarOpen) {
      this.renderCalendar();
    }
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

    this.calYear = this.currentYear;
    this.calMonth = this.currentMonth;

    this.updateMonthLabel();
    this.updatePillUI();
    if (this.isCalendarOpen) {
      this.renderCalendar();
    }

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
}

customElements.define('expense-search', ExpenseSearch);
