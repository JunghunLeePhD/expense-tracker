import { api, fetchAllItemsForExport, isDemoMode } from '../api.js';
import { store } from '../store.js';
import { formatCurrencyTotalsHtml, isItemUnconfirmed, parseLinkedItemIds, serializeLinkedItemIds } from '../utils/format.js';
import { formatDateWithWeekday, getTodayLocalDate } from '../utils/date.js';
import { filterItemsByChartSelection } from '../utils/stats.js';
import { renderActiveChipsBarHtml } from '../utils/spotlight.js';
import { exportDb, exportToCsv } from '../utils/csv.js';
import { getLastSeenUpdateVersion, hasUnreadUpdates } from '../utils/updates.js';
import './mode-toast.js';
import './loading-progress-bar.js';
import './expense-modal.js';
import './expense-options.js';
import './expense-add.js';
import './expense-search.js';
import './expense-list.js';
import './expense-stats.js';

const SORT_OPTIONS = [
  { field: 'date', order: 'desc' },
  { field: 'date', order: 'asc' },
  { field: 'price', order: 'desc' },
  { field: 'price', order: 'asc' }
];

function toPocketBaseSort(field, order) {
  if (field === 'price') {
    return order === 'asc' ? '+price,-date,-id' : '-price,-date,-id';
  }
  if (field === 'date') {
    return order === 'asc' ? '+date,-id' : '-date,-id';
  }
  return '-date,-id';
}

function formatSortLabel(sortState) {
  const s = sortState || { field: null, order: 'desc' };
  if (s.field === 'price') {
    return s.order === 'asc' ? '금액 낮은순' : '금액 높은순';
  }
  if (s.field === 'date') {
    return s.order === 'asc' ? '오래된순' : '최신순';
  }
  return '최신순';
}

/**
 * <expense-app>
 * Master application layout shell & top-level orchestrator.
 * Pure composition of autonomous Web Components driven by reactive store.
 */
export class ExpenseApp extends HTMLElement {
  constructor() {
    super();
    this._unsubs = [];
    this._loadAbortController = null;
    this._silentLoadAbortController = null;
    this._itemLoadEpoch = 0;
    this._optionLoadEpoch = 0;
    this._pendingRealtimeItemReload = false;
    this._currentSort = '-date,-id';
    this._prevChartSelectedDate = null;
    this._sortBeforeChartDate = null;
    this._realtimeItemDebounceTimer = null;
    this._realtimeOptionDebounceTimer = null;
    this._lastLocalItemReloadAt = 0;
    this._lastLocalOptionReloadAt = 0;
    this._earliestLoadedMonth = null;
    this._isMonthPickerOpen = false;
    this._pickerYear = new Date().getFullYear();
  }

  async connectedCallback() {
    this.innerHTML = `
      <div class="app-layout">
        <!-- Fullscreen Window Drag & Drop Overlay for SQLite DB migration -->
        <div class="global-drop-overlay" id="global-drop-overlay" style="display: none;">
          <div class="global-drop-card">
            <div class="global-drop-icon">🗄️</div>
            <h3 class="global-drop-title">SQLite 데이터베이스 파일을 여기에 놓으세요</h3>
            <p class="global-drop-subtitle">놓는 즉시 마이그레이션 화면이 열리고 가져오기가 시작됩니다 (.sqlite, .db, .csv)</p>
          </div>
        </div>

        <mode-toast id="mode-toast"></mode-toast>
        <expense-modal id="expense-modal"></expense-modal>
        <expense-options id="expense-options"></expense-options>
        <expense-add id="expense-add"></expense-add>

        <div class="workspace-container">
          <main class="main-content">
            ${isDemoMode() ? `
              <div class="demo-mode-banner" id="demo-mode-banner" role="region" aria-label="데모 모드 안내">
                <div class="demo-mode-banner-text">
                  <span class="demo-mode-badge">🧪 데모 모드</span>
                  <span class="demo-mode-desc">원본 데이터를 복제해 실행 중입니다. 페이지를 닫으면 변경사항이 자동 삭제됩니다.</span>
                </div>
                <div class="demo-mode-actions">
                  <button type="button" class="btn-demo-action" id="btn-demo-reclone" title="원본 데이터로 다시 복제">🔄 다시 복제</button>
                  <a class="btn-demo-action btn-demo-exit" href="/" title="데모 종료 후 원본으로 이동">🚪 데모 종료</a>
                </div>
              </div>
            ` : ''}
            <loading-progress-bar id="loading-progress-bar"></loading-progress-bar>

            <div class="mobile-context-strip" id="mobile-context-strip">
              <div class="mobile-context-inner">
                <div class="mobile-context-top">
                  <div class="mobile-month-nav" role="group" aria-label="월 탐색">
                    <button type="button" class="btn-month-nav" id="mobile-prev-month" title="이전 달" aria-label="이전 달">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="15 18 9 12 15 6"></polyline>
                      </svg>
                    </button>
                    <button type="button" class="mobile-month-label btn-month-label" id="mobile-month-label" title="월 선택" aria-haspopup="dialog" aria-expanded="false"></button>
                    <button type="button" class="btn-month-nav" id="mobile-next-month" title="다음 달" aria-label="다음 달">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="9 18 15 12 9 6"></polyline>
                      </svg>
                    </button>
                  </div>
                  <div class="mobile-sort-nav" role="group" aria-label="정렬 순서">
                    <button type="button" class="btn-sort-nav" id="mobile-prev-sort" title="이전 정렬 기준" aria-label="이전 정렬 기준">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="15 18 9 12 15 6"></polyline>
                      </svg>
                    </button>
                    <button type="button" class="btn-mobile-sort" id="btn-mobile-sort" title="정렬 순서 변경">
                      <svg class="sort-btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <line x1="8" y1="6" x2="21" y2="6"></line>
                        <line x1="8" y1="12" x2="18" y2="12"></line>
                        <line x1="8" y1="18" x2="14" y2="18"></line>
                        <polyline points="3 8 5 6 7 8"></polyline>
                        <line x1="5" y1="6" x2="5" y2="18"></line>
                      </svg>
                      <span id="mobile-sort-label">최신순</span>
                    </button>
                    <button type="button" class="btn-sort-nav" id="mobile-next-sort" title="다음 정렬 기준" aria-label="다음 정렬 기준">
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <polyline points="9 18 15 12 9 6"></polyline>
                      </svg>
                    </button>
                  </div>
                </div>
                <div class="mobile-summary-pill" id="mobile-summary-pill">
                  <div class="mobile-summary-meta">
                    <span class="mobile-summary-dot" aria-hidden="true"></span>
                    <span class="mobile-summary-count" id="mobile-summary-count">0건</span>
                    <button
                      type="button"
                      class="summary-unconfirmed-pill"
                      id="btn-filter-unconfirmed"
                      style="display: none;"
                      aria-pressed="false"
                      title="전체 기간 미확인 취소 항목 보기 / 해제"
                    ></button>
                  </div>
                  <div class="mobile-summary-amount" id="mobile-summary-amount">0</div>
                </div>
                <div class="mobile-active-chips-bar" id="mobile-active-chips-bar" style="display: none;"></div>
              </div>
            </div>

            <div class="month-picker-popover" id="mobile-month-picker" role="dialog" aria-label="월 선택" style="display: none;">
              <div class="month-picker-header">
                <button type="button" class="btn-picker-year" id="picker-prev-year" title="이전 연도" aria-label="이전 연도">◀</button>
                <span class="picker-year-label" id="picker-year-label"></span>
                <button type="button" class="btn-picker-year" id="picker-next-year" title="다음 연도" aria-label="다음 연도">▶</button>
                <button type="button" class="btn-picker-today" id="picker-btn-this-month">이번 달</button>
              </div>
              <div class="month-picker-grid" id="month-picker-grid"></div>
              <div class="month-picker-native-row">
                <label class="picker-native-label" for="mobile-month-input">직접 선택</label>
                <input type="month" class="month-picker-input" id="mobile-month-input" />
              </div>
            </div>

            <div class="mobile-sheet-backdrop" id="mobile-sheet-backdrop"></div>

            <section class="controls-section">
              <div class="mode-container mode-search" id="search-section">
                <expense-search id="expense-search"></expense-search>
              </div>
            </section>

            <expense-stats id="expense-stats"></expense-stats>

            <section class="list-section">
              <expense-list id="expense-list"></expense-list>
            </section>

            <!-- Floating Scroll Top / Bottom Controls -->
            <div class="scroll-nav-controls" id="scroll-nav-controls" role="group" aria-label="목록 상하 이동">
              <button type="button" class="scroll-nav-btn" id="btn-scroll-top" title="맨 위로 이동" aria-label="맨 위로 이동">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="18 15 12 9 6 15"></polyline>
                </svg>
              </button>
              <button type="button" class="scroll-nav-btn" id="btn-scroll-bottom" title="맨 아래로 이동" aria-label="맨 아래로 이동">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <polyline points="6 9 12 15 18 9"></polyline>
                </svg>
              </button>
            </div>

            <!-- Unified Thumb-Zone Bottom Navigation Dock (설정 / 통계 / 검색 / 추가) -->
            <nav class="mobile-bottom-dock" id="mobile-bottom-dock" aria-label="메인 탐색">
              <button type="button" class="dock-item" id="dock-btn-options" data-dock="options">
                <span class="dock-icon-wrap">
                  <svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="3"></circle>
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                  </svg>
                  <span class="dock-badge dock-update-badge" id="dock-updates-badge" style="display: none;" aria-label="새 업데이트 안내 있음">N</span>
                </span>
                <span class="dock-label">설정</span>
              </button>
              <button type="button" class="dock-item" id="btn-toggle-stats-mobile" data-dock="stats">
                <svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="18" y1="20" x2="18" y2="10"></line>
                  <line x1="12" y1="20" x2="12" y2="4"></line>
                  <line x1="6" y1="20" x2="6" y2="14"></line>
                </svg>
                <span class="dock-label">통계</span>
              </button>
              <button type="button" class="dock-item" id="dock-btn-filter" data-dock="filter">
                <span class="dock-icon-wrap">
                  <svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7"></circle>
                    <line x1="16.5" y1="16.5" x2="21" y2="21"></line>
                  </svg>
                  <span class="dock-badge" id="dock-filter-badge" style="display: none;">0</span>
                </span>
                <span class="dock-label">검색</span>
              </button>
              <button type="button" class="dock-item" id="dock-btn-add" data-dock="add" aria-label="새 지출 추가">
                <svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                <span class="dock-label">추가</span>
              </button>
            </nav>
          </main>
        </div>
      </div>
    `;

    this.bindEvents();
    this.subscribeStore();
    await this.loadInitialData();
    this.connectRealtimeSync();
  }

  connectRealtimeSync() {
    this._unsubscribeRealtime = api.subscribeRealtime(
      (event) => {
        if (!event?.record) return;
        if (event.record.collectionName === 'options') {
          if (this._realtimeOptionDebounceTimer) clearTimeout(this._realtimeOptionDebounceTimer);
          this._realtimeOptionDebounceTimer = setTimeout(() => {
            if (!this.shouldSkipRealtimeOptionReload()) this.reloadOptions();
          }, 120);
        } else {
          if (this._realtimeItemDebounceTimer) clearTimeout(this._realtimeItemDebounceTimer);
          this._realtimeItemDebounceTimer = setTimeout(() => {
            if (this.shouldSkipRealtimeItemReload()) {
              if (this._loadAbortController) this._pendingRealtimeItemReload = true;
              return;
            }
            this.silentReloadItems();
          }, 120);
        }
      },
      (status) => store.setRealtimeStatus(status),
      () => {
        if (this._loadAbortController) {
          this._pendingRealtimeItemReload = true;
        } else {
          this.silentReloadItems();
        }
        this.reloadOptions();
      }
    );
  }

  disconnectedCallback() {
    if (this._realtimeItemDebounceTimer) {
      clearTimeout(this._realtimeItemDebounceTimer);
      this._realtimeItemDebounceTimer = null;
    }
    if (this._realtimeOptionDebounceTimer) {
      clearTimeout(this._realtimeOptionDebounceTimer);
      this._realtimeOptionDebounceTimer = null;
    }
    if (this._loadAbortController) {
      this._loadAbortController.abort();
      this._loadAbortController = null;
    }
    if (this._silentLoadAbortController) {
      this._silentLoadAbortController.abort();
      this._silentLoadAbortController = null;
    }
    if (this._unsubscribeRealtime) this._unsubscribeRealtime();
    if (this._onKeyDown) window.removeEventListener('keydown', this._onKeyDown);
    if (this._onDragEnter) {
      window.removeEventListener('dragenter', this._onDragEnter);
      window.removeEventListener('dragover', this._onDragOver);
      window.removeEventListener('dragleave', this._onDragLeave);
      window.removeEventListener('drop', this._onDrop);
    }
    if (this._onDocClickForPicker) {
      document.removeEventListener('click', this._onDocClickForPicker);
      this._onDocClickForPicker = null;
    }
    if (this._mobileMql && this._onViewportChange) {
      this._mobileMql.removeEventListener?.('change', this._onViewportChange);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.classList.remove('mobile-overlay-open');
      document.body.classList.remove('mobile-overlay-open');
    }
    this._unsubs.forEach((unsub) => unsub());
    this._unsubs = [];
  }

  subscribeStore() {
    const onContextFilterChange = () => this.updateMobileContextStrip();
    const onSummaryChange = () => this.updateSummaryBar();
    this._prevChartSelectedDate = store.getState().chartSelectedDate || null;

    this._unsubs.push(
      store.subscribe('isMobileFormOpen', (isOpen) => {
        this.querySelector('.controls-section')?.classList.toggle('mobile-expanded', Boolean(isOpen));
      }),
      store.subscribe('mobileActiveSheet', (sheet) => {
        this.updateMobileDock(sheet);
        if (sheet === 'search') this.querySelector('#expense-search')?.onSpotlightOpen?.();
        this.syncMobileOverlayLock();
      }),
      store.subscribe('editItem', () => this.syncMobileOverlayLock()),
      store.subscribe('isOptionsOpen', () => {
        this.updateMobileDock(store.getState().mobileActiveSheet);
        this.syncMobileOverlayLock();
      }),
      store.subscribe('isAddModalOpen', (isOpen) => {
        this.querySelector('#dock-btn-add')?.classList.toggle('active', Boolean(isOpen));
        this.updateMobileDock(store.getState().mobileActiveSheet);
        this.syncMobileOverlayLock();
      }),
      store.subscribe('sort', (sortState) => this.updateMobileSortLabel(sortState)),
      store.subscribe('filters', onContextFilterChange),
      store.subscribe('chartSelectedKinds', onContextFilterChange),
      store.subscribe('chartSelectedDate', onContextFilterChange),
      store.subscribe('chartSelectedDates', onContextFilterChange),
      store.subscribe('chartSelectedDate', (date) => this.handleChartSelectedDateChanged(date)),
      store.subscribe('items', onSummaryChange),
      store.subscribe('pagination', onSummaryChange),
      store.subscribe('filters', onSummaryChange),
      store.subscribe('chartSelectedKinds', onSummaryChange),
      store.subscribe('chartSelectedDate', onSummaryChange),
      store.subscribe('chartSelectedDates', onSummaryChange),
      store.subscribe('globalUnconfirmedCount', onSummaryChange),
      store.subscribe('isStatsOpen', (isOpen) => {
        this.querySelector('#btn-toggle-stats-mobile')?.classList.toggle('active', isOpen);
        if (isOpen) {
          this.scrollToTop();
        }
      }),
      store.subscribe('hasUnreadUpdate', (hasUnread) => this.updateOptionsUpdateBadge(hasUnread)),
      store.subscribe('isOnline', (isOnline) => this.updateNetworkStatus(isOnline))
    );
  }

  bindEvents() {
    this.bindDockEvents();
    this.bindContextStripAndPickerEvents();
    this.bindComponentActionEvents();
    this.bindGlobalWindowEvents();
  }

  getScrollTop() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
    return Math.max(
      window.scrollY || 0,
      window.pageYOffset || 0,
      document.documentElement?.scrollTop || 0,
      document.body?.scrollTop || 0
    );
  }

  scrollToPosition(getTargetTop) {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const resolveTarget = () => (typeof getTargetTop === 'function' ? getTargetTop() : Number(getTargetTop) || 0);
    const scrollEl = (el, top) => {
      if (!el) return;
      if (typeof el.scrollTo === 'function') {
        el.scrollTo({ top, behavior: 'smooth' });
      } else {
        el.scrollTop = top;
      }
    };

    const run = () => {
      const top = Math.max(0, resolveTarget());
      if (typeof window.scrollTo === 'function') {
        window.scrollTo({ top, behavior: 'smooth' });
      }
      scrollEl(document.scrollingElement, top);
      scrollEl(document.documentElement, top);
      scrollEl(document.body, top);
    };

    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(run);
    } else {
      run();
    }
  }

  scrollToTop() {
    this.scrollToPosition(0);
  }

  scrollToBottom() {
    this.scrollToPosition(() => Math.max(
      document.scrollingElement?.scrollHeight || 0,
      document.documentElement?.scrollHeight || 0,
      document.body?.scrollHeight || 0
    ));
  }

  bindDockEvents() {
    this.querySelector('#btn-toggle-stats-mobile')?.addEventListener('click', () => {
      const { isStatsOpen, isOptionsOpen, isAddModalOpen, mobileActiveSheet } = store.getState();
      if (isOptionsOpen) store.closeOptionsModal();
      if (isAddModalOpen) store.closeAddModal();
      if (mobileActiveSheet !== 'none') store.closeMobileSheets();

      const scrolledFarDown = this.getScrollTop() > 180;
      if (!isStatsOpen) {
        store.setStatsOpen(true);
      } else if (scrolledFarDown) {
        this.scrollToTop();
      } else {
        store.setStatsOpen(false);
      }
    });

    this.querySelector('#dock-btn-options')?.addEventListener('click', () => {
      if (store.getState().isOptionsOpen) store.closeOptionsModal();
      else store.openOptionsModal();
    });

    this.querySelector('#dock-btn-filter')?.addEventListener('click', () => {
      const { mobileActiveSheet, isOptionsOpen } = store.getState();
      if (isOptionsOpen) store.closeOptionsModal();
      if (mobileActiveSheet === 'search') store.closeMobileSheets();
      else store.openMobileSheet('search');
    });

    this.querySelector('#dock-btn-add')?.addEventListener('click', () => store.toggleAddModal());
    this.querySelector('#mobile-sheet-backdrop')?.addEventListener('click', () => store.closeMobileSheets());
    this.querySelector('#btn-scroll-top')?.addEventListener('click', () => this.scrollToTop());
    this.querySelector('#btn-scroll-bottom')?.addEventListener('click', () => this.scrollToBottom());
  }

  bindContextStripAndPickerEvents() {
    this.querySelector('#btn-demo-reclone')?.addEventListener('click', async () => {
      try {
        await api.resetDemoSandbox();
        await Promise.all([
          this.reloadOptions(),
          this.reloadItems()
        ]);
        this.querySelector('#mode-toast')?.showMessage('🔄 원본 데이터로 다시 복제되었습니다');
      } catch (err) {
        console.error('[Demo Reclone] Failed:', err);
        this.querySelector('#mode-toast')?.showMessage(`❌ 다시 복제 실패: ${err?.message || '오류'}`, 'error');
      }
    });

    this.querySelector('#mobile-prev-month')?.addEventListener('click', () => {
      this.closeMonthPicker();
      this.querySelector('#expense-search')?.navigateMonth(-1);
      this.updateMobileContextStrip();
    });
    this.querySelector('#mobile-next-month')?.addEventListener('click', () => {
      this.closeMonthPicker();
      this.querySelector('#expense-search')?.navigateMonth(1);
      this.updateMobileContextStrip();
    });
    this.querySelector('#mobile-month-label')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleMonthPicker();
    });
    this.addEventListener('toggle-month-picker', () => this.toggleMonthPicker());

    this.querySelector('#picker-prev-year')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._pickerYear -= 1;
      this.renderMonthPicker();
    });
    this.querySelector('#picker-next-year')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this._pickerYear += 1;
      this.renderMonthPicker();
    });
    this.querySelector('#picker-btn-this-month')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.querySelector('#expense-search')?.applyPeriod('this-month', true);
      this.closeMonthPicker();
      this.updateMobileContextStrip();
    });
    this.querySelector('#month-picker-grid')?.addEventListener('click', (e) => {
      const monthBtn = e.target.closest('[data-picker-month]');
      const monthNum = Number(monthBtn?.dataset.pickerMonth);
      if (monthNum >= 1 && monthNum <= 12) {
        this.querySelector('#expense-search')?.setYearMonth(this._pickerYear, monthNum, true);
        this.closeMonthPicker();
        this.updateMobileContextStrip();
      }
    });
    this.querySelector('#mobile-month-input')?.addEventListener('change', (e) => {
      const match = /^(\d{4})-(\d{2})$/.exec((e.target?.value || '').trim());
      if (match) {
        this.querySelector('#expense-search')?.setYearMonth(Number(match[1]), Number(match[2]), true);
        this.closeMonthPicker();
        this.updateMobileContextStrip();
      }
    });

    this._onDocClickForPicker = (e) => {
      if (!this._isMonthPickerOpen) return;
      if (e.target.closest('#mobile-month-picker') || e.target.closest('#mobile-month-label')) return;
      this.closeMonthPicker();
    };
    document.addEventListener('click', this._onDocClickForPicker);

    this.querySelector('#mobile-prev-sort')?.addEventListener('click', () => this.cycleMobileSort(-1));
    this.querySelector('#btn-mobile-sort')?.addEventListener('click', () => this.cycleMobileSort(1));
    this.querySelector('#mobile-next-sort')?.addEventListener('click', () => this.cycleMobileSort(1));

    this.querySelector('#mobile-active-chips-bar')?.addEventListener('click', (e) => {
      const chipClose = e.target.closest('.btn-chip-remove');
      if (chipClose?.dataset.type) {
        const type = chipClose.dataset.type;
        if (type === 'chartKinds') store.setChartSelectedKinds(null);
        else if (type === 'chartDate') store.setChartSelectedDate(null);
        else {
          this.querySelector('#expense-search')?.clearFilter(type);
          this.updateMobileContextStrip();
        }
        return;
      }
      if (e.target.closest('#btn-mobile-clear-all-chips')) {
        this.querySelector('#expense-search')?.resetFilters();
        this.updateMobileContextStrip();
      }
    });

    const handleSummaryCurrencyClick = (target) => {
      const badge = target?.closest?.('.currency-total-item[data-filter-type="currency"]');
      const val = (badge?.dataset?.filterVal || '').trim();
      const searchEl = this.querySelector('#expense-search');
      if (!val || !searchEl) return;

      const currentCurr = (store.getState().filters?.currency || '').trim();
      if (currentCurr === val) {
        searchEl.clearFilter('currency');
      } else {
        store.closeMobileSheets();
        searchEl.setFilter('currency', val);
      }
      this.updateMobileContextStrip();
    };

    const summaryAmountEl = this.querySelector('#mobile-summary-amount');
    summaryAmountEl?.addEventListener('click', (e) => handleSummaryCurrencyClick(e.target));
    summaryAmountEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const badge = e.target?.closest?.('.currency-total-item[data-filter-type="currency"]');
        if (badge) {
          e.preventDefault();
          handleSummaryCurrencyClick(badge);
        }
      }
    });

    this.querySelector('#btn-filter-unconfirmed')?.addEventListener('click', () => {
      store.closeMobileSheets();
      this.querySelector('#expense-search')?.toggleQuickUnconfirmedFilter();
      this.updateMobileContextStrip();
    });
  }

  bindComponentActionEvents() {
    this.addEventListener('search-items', (e) => this.handleSearch(e.detail));
    this.addEventListener('add-item', (e) => this.handleAddItem(e.detail));
    this.addEventListener('add-installment', (e) => this.handleAddInstallment(e.detail));
    this.addEventListener('save-item', (e) => this.handleSaveItem(e.detail));
    this.addEventListener('convert-to-installment', (e) => this.handleConvertToInstallment(e.detail));
    this.addEventListener('delete-item', (e) => this.handleDeleteItem(e.detail.id));
    this.addEventListener('delete-installment', (e) => this.handleDeleteInstallment(e.detail));
    this.addEventListener('add-option', (e) => this.handleAddOption(e.detail));
    this.addEventListener('reorder-options', (e) => this.handleReorderOptions(e.detail));
    this.addEventListener('delete-option', (e) => this.handleDeleteOption(e.detail.id));
    this.addEventListener('open-ai-settings', () => {
      store.closeAddModal();
      store.openOptionsModal();
      this.querySelector('#expense-options')?.switchTab('ai');
    });
    this.addEventListener('ai-analysis-completed', () => {
      this.querySelector('#mode-toast')?.showMessage('✨ AI 분석 완료 — 확인 후 추가하세요');
    });
    this.addEventListener('price-copied', (e) => {
      const modeToast = this.querySelector('#mode-toast');
      if (!modeToast) return;
      modeToast.showMessage(e.detail?.success ? `✓ ${e.detail.value}` : '⚠️ 복사 실패');
    });
    this.addEventListener('id-copied', (e) => {
      const modeToast = this.querySelector('#mode-toast');
      if (!modeToast) return;
      modeToast.showMessage(e.detail?.success ? `✓ ${e.detail.value}` : '⚠️ 복사 실패');
    });
    this.addEventListener('create-linked-cancellation', (e) => {
      const sourceItem = e.detail?.item || null;
      store.closeEditModal();
      this.querySelector('#expense-add')?.openForCancellation(sourceItem);
    });
    this.addEventListener('open-linked-item', async (e) => {
      const targetId = String(e.detail?.id || '').trim();
      if (!targetId) return;
      const items = store.getState().items || [];
      let targetItem = items.find((item) => String(item?.id || '').trim() === targetId);
      if (!targetItem) {
        try {
          targetItem = await api.getItem(targetId);
        } catch (_) {
          this.querySelector('#mode-toast')?.showMessage(`⚠️ 연결 항목을 찾을 수 없습니다 (#${targetId.slice(0, 8)})`);
          return;
        }
      }
      if (targetItem) {
        store.openEditModal(targetItem);
      }
    });
    this.addEventListener('unlink-reverse-item', (e) => this.handleUnlinkReverseItem(e.detail));
    this.addEventListener('toggle-cancellation-confirmed', (e) => this.handleToggleCancellationConfirmed(e.detail));
    this.addEventListener('toggle-item-unconfirmed', (e) => this.handleToggleItemUnconfirmed(e.detail));

    const refreshCurrentMonth = async () => {
      await this.reloadOptions();
      const searchEl = this.querySelector('#expense-search');
      if (searchEl) searchEl.applyPeriod('this-month');
      else await this.reloadItems({});
    };

    this.addEventListener('migration-completed', refreshCurrentMonth);
    this.addEventListener('data-reset', async (e) => {
      await refreshCurrentMonth();
      const msg = e.detail?.mode === 'reset_all' ? '전체 초기화 완료' : '전체 삭제 완료';
      this.querySelector('#mode-toast')?.showMessage(msg);
    });

    this.addEventListener('reset-filters', () => this.querySelector('#expense-search')?.resetFilters());
    this.addEventListener('search-state-changed', () => this.updateMobileContextStrip());
    this.addEventListener('load-more-items', () => this.handleLoadMore());
    this.addEventListener('load-all-items', () => this.handleLoadAll());
    this.addEventListener('load-prev-month', () => this.handleLoadPrevMonth());
    this.addEventListener('sort-changed', (e) => this.handleSortChanged(e.detail));
    this.addEventListener('export-csv', () => this.exportCsv());

    this.addEventListener('filter-by-badge', (e) => {
      const { type, value } = e.detail;
      const searchEl = this.querySelector('#expense-search');
      if (searchEl) {
        store.closeMobileSheets();
        searchEl.setFilter(type, value);
        this.updateMobileContextStrip();
      }
    });
  }

  bindGlobalWindowEvents() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      this._mobileMql = window.matchMedia('(max-width: 768px)');
      this._onViewportChange = () => this.syncMobileOverlayLock();
      this._mobileMql.addEventListener?.('change', this._onViewportChange);
    }

    window.addEventListener('online', () => store.setIsOnline(true));
    window.addEventListener('offline', () => store.setIsOnline(false));

    let dragCounter = 0;
    const dropOverlay = this.querySelector('#global-drop-overlay');

    this._onDragEnter = (e) => {
      if (store.getState().isAddModalOpen) return;
      if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
        dragCounter++;
        if (dropOverlay) dropOverlay.style.display = 'flex';
      }
    };
    this._onDragOver = (e) => {
      if (store.getState().isAddModalOpen) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    this._onDragLeave = () => {
      if (store.getState().isAddModalOpen) return;
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        if (dropOverlay) dropOverlay.style.display = 'none';
      }
    };
    this._onDrop = (e) => {
      if (store.getState().isAddModalOpen) return;
      e.preventDefault();
      dragCounter = 0;
      if (dropOverlay) dropOverlay.style.display = 'none';
      if (e.dataTransfer?.files?.length > 0) {
        const file = e.dataTransfer.files[0];
        const optionsEl = this.querySelector('#expense-options');
        if (optionsEl) {
          store.openOptionsModal();
          optionsEl.setDroppedFile(file, true);
        }
      }
    };

    window.addEventListener('dragenter', this._onDragEnter);
    window.addEventListener('dragover', this._onDragOver);
    window.addEventListener('dragleave', this._onDragLeave);
    window.addEventListener('drop', this._onDrop);

    this._onKeyDown = (e) => this.handleGlobalKeyDown(e);
    window.addEventListener('keydown', this._onKeyDown);
  }

  async exportCsv() {
    if (this._isExportingCsv) return;
    this._isExportingCsv = true;
    const { filters, items, pagination } = store.getState();
    try {
      const allItems = await fetchAllItemsForExport(filters, items, pagination, (prog) => {
        store.setLoadingProgress({
          loaded: prog.loaded,
          total: prog.total,
          percent: prog.percent,
          message: `CSV 내보내기 데이터 불러오는 중... ${prog.loaded.toLocaleString()} / ${prog.total.toLocaleString()} (${prog.percent}%)`
        });
      });
      if (pagination?.hasMore) store.setLoading(false);
      exportToCsv(allItems, `expenses_${getTodayLocalDate()}.csv`);
    } catch (err) {
      console.error('Failed to export CSV:', err);
      store.setLoading(false);
      alert(`CSV 내보내기 실패: ${err.message}`);
    } finally {
      this._isExportingCsv = false;
    }
  }

  exportDb() {
    exportDb();
  }

  handleGlobalKeyDown(e) {
    if (e.isComposing || e.keyCode === 229) return;
    const isInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName);
    const { editItem, isOptionsOpen, isAddModalOpen } = store.getState();

    if (isAddModalOpen) {
      if (e.key === 'Escape') {
        store.closeAddModal();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        this.querySelector('#expense-add')?.submitCurrentTab();
        return;
      }
      if (e.shiftKey && e.key === 'Enter' && e.target?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        store.closeAddModal();
      }
      return;
    }

    if (
      !editItem && !isOptionsOpen &&
      (((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) ||
        (!isInput && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === '/'))
    ) {
      e.preventDefault();
      if (store.getState().mobileActiveSheet === 'search') store.closeMobileSheets();
      else store.openMobileSheet('search');
      return;
    }

    if (e.shiftKey && e.key === 'Enter' && !editItem && !isOptionsOpen) {
      e.preventDefault();
      store.openAddModal();
      return;
    }

    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !editItem && !isOptionsOpen) {
      e.preventDefault();
      this.querySelector('#expense-search')?.triggerSearch();
      return;
    }

    if (e.altKey && (e.key === 's' || e.key === 'S' || e.key === 'ㄴ')) {
      e.preventDefault();
      store.toggleStats();
      return;
    }
    if (e.altKey && (e.key === 'e' || e.key === 'E' || e.key === 'ㄷ')) {
      e.preventDefault();
      this.exportCsv();
      return;
    }
    if (e.altKey && (e.key === 'd' || e.key === 'D' || e.key === 'ㅇ')) {
      e.preventDefault();
      this.exportDb();
      return;
    }

    if (e.key === 'Escape') {
      if (this._isMonthPickerOpen) {
        this.closeMonthPicker();
        return;
      }
      if (isOptionsOpen) {
        store.closeOptionsModal();
        return;
      }
      if (editItem) return;
      if (store.getState().mobileActiveSheet !== 'none' || store.getState().isMobileFormOpen) {
        store.closeMobileSheets();
        return;
      }
      this.querySelector('#expense-search')?.resetFilters();
      return;
    }

    if ((e.metaKey || (e.ctrlKey && !isInput)) && e.key === 'Backspace') {
      e.preventDefault();
      this.querySelector('#expense-list')?.deleteLatest();
    }
  }

  syncMobileOverlayLock() {
    if (typeof document === 'undefined') return;
    const state = store.getState();
    const hasOverlay = (
      state.mobileActiveSheet !== 'none' ||
      Boolean(state.editItem) ||
      Boolean(state.isOptionsOpen) ||
      Boolean(state.isAddModalOpen)
    );
    document.documentElement.classList.toggle('mobile-overlay-open', hasOverlay);
    document.body.classList.toggle('mobile-overlay-open', hasOverlay);
  }

  updateMobileDock(sheet) {
    const state = store.getState();
    const activeSheet = sheet || state.mobileActiveSheet || 'none';
    const backdrop = this.querySelector('#mobile-sheet-backdrop');
    if (backdrop) backdrop.classList.toggle('active', activeSheet !== 'none');

    this.querySelector('#btn-toggle-stats-mobile')?.classList.toggle('active', Boolean(state.isStatsOpen));
    this.querySelector('#dock-btn-options')?.classList.toggle('active', Boolean(state.isOptionsOpen));
    this.querySelector('#dock-btn-filter')?.classList.toggle('active', activeSheet === 'search');
    this.querySelector('#dock-btn-add')?.classList.toggle('active', Boolean(state.isAddModalOpen));
  }

  toggleMonthPicker() {
    if (this._isMonthPickerOpen) {
      this.closeMonthPicker();
      return;
    }
    const picker = this.querySelector('#mobile-month-picker');
    if (!picker) return;
    const searchEl = this.querySelector('#expense-search');
    this._pickerYear = searchEl?.currentYear || new Date().getFullYear();
    this._isMonthPickerOpen = true;
    this.renderMonthPicker();
    picker.style.display = 'block';
    this.querySelector('#mobile-month-label')?.setAttribute('aria-expanded', 'true');
  }

  closeMonthPicker() {
    const picker = this.querySelector('#mobile-month-picker');
    if (picker) picker.style.display = 'none';
    this._isMonthPickerOpen = false;
    this.querySelector('#mobile-month-label')?.setAttribute('aria-expanded', 'false');
  }

  renderMonthPicker() {
    const yearLabel = this.querySelector('#picker-year-label');
    const grid = this.querySelector('#month-picker-grid');
    const monthInput = this.querySelector('#mobile-month-input');
    const searchEl = this.querySelector('#expense-search');
    if (yearLabel) yearLabel.textContent = `${this._pickerYear}년`;

    const now = new Date();
    const todayY = now.getFullYear();
    const todayM = now.getMonth() + 1;
    const activeY = searchEl?.currentYear;
    const activeM = searchEl?.currentMonth;
    const isAll = searchEl?.activePeriod === 'all';

    if (monthInput && activeY && activeM) {
      monthInput.value = `${activeY}-${String(activeM).padStart(2, '0')}`;
    }

    if (grid) {
      grid.innerHTML = Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => {
        const isActive = !isAll && activeY === this._pickerYear && activeM === m;
        const isCurrent = todayY === this._pickerYear && todayM === m;
        const cls = ['btn-picker-month', isActive ? 'active' : '', isCurrent ? 'is-current-month' : ''].filter(Boolean).join(' ');
        return `<button type="button" class="${cls}" data-picker-month="${m}">${m}월</button>`;
      }).join('');
    }
  }

  updateMobileContextStrip() {
    const searchEl = this.querySelector('#expense-search');
    const monthLabel = this.querySelector('#mobile-month-label');
    const chipsBar = this.querySelector('#mobile-active-chips-bar');
    const filterBadge = this.querySelector('#dock-filter-badge');

    if (searchEl && monthLabel) {
      if (searchEl.activePeriod === 'all') {
        monthLabel.textContent = '전체 기간';
      } else if (
        this._earliestLoadedMonth &&
        (this._earliestLoadedMonth.year !== searchEl.currentYear || this._earliestLoadedMonth.month !== searchEl.currentMonth)
      ) {
        const startStr = `${this._earliestLoadedMonth.year}.${String(this._earliestLoadedMonth.month).padStart(2, '0')}`;
        const endStr = `${searchEl.currentYear}.${String(searchEl.currentMonth).padStart(2, '0')}`;
        monthLabel.textContent = `${startStr} ~ ${endStr}`;
      } else {
        monthLabel.textContent = `${searchEl.currentYear}년 ${searchEl.currentMonth}월`;
      }
    }

    if (searchEl && chipsBar) {
      const searchChips = typeof searchEl.getActiveChips === 'function' ? searchEl.getActiveChips() : [];
      const customDateActive = searchEl.activePeriod === 'custom' && searchEl.querySelector('#search-date')?.value.trim();
      const hasDateChip = searchChips.some((c) => c.key === 'date');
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
      const badgeCount = chips.length + (customDateActive && !hasDateChip ? 1 : 0);

      if (filterBadge) {
        filterBadge.textContent = String(badgeCount);
        filterBadge.style.display = badgeCount > 0 ? 'inline-flex' : 'none';
      }

      if (chips.length === 0) {
        chipsBar.innerHTML = '';
        chipsBar.style.display = 'none';
      } else {
        chipsBar.style.display = 'flex';
        chipsBar.innerHTML = renderActiveChipsBarHtml(chips, 'btn-mobile-clear-all-chips', (v) => searchEl.escape(v));
      }
    }
  }

  updateMobileSortLabel(sortState) {
    const label = this.querySelector('#mobile-sort-label');
    if (label) {
      label.textContent = formatSortLabel(sortState || store.getState().sort);
    }
  }

  cycleMobileSort(delta = 1) {
    const cur = store.getState().sort || { field: null, order: 'desc' };
    const curIdx = SORT_OPTIONS.findIndex((opt) => (
      cur.field ? (opt.field === cur.field && opt.order === cur.order) : (opt.field === 'date' && opt.order === 'desc')
    ));
    const safeIdx = curIdx >= 0 ? curIdx : 0;
    const step = delta < 0 ? -1 : 1;
    const nextIdx = (safeIdx + step + SORT_OPTIONS.length) % SORT_OPTIONS.length;
    this.handleSortChanged(SORT_OPTIONS[nextIdx]);
  }

  updateSummaryBar() {
    const mobileCount = this.querySelector('#mobile-summary-count');
    const mobileAmount = this.querySelector('#mobile-summary-amount');
    if (!mobileCount || !mobileAmount) return;

    const { items, pagination, chartSelectedKinds, chartSelectedDate, chartSelectedDates } = store.getState();
    const hasChartFilter = Array.isArray(chartSelectedKinds) || Boolean(chartSelectedDate);
    const effectiveChartDates = Array.isArray(chartSelectedDates) && chartSelectedDates.length > 0
      ? chartSelectedDates
      : chartSelectedDate;
    const displayItems = hasChartFilter
      ? filterItemsByChartSelection(items, chartSelectedKinds, effectiveChartDates)
      : items;
    const total = hasChartFilter ? displayItems.length : (pagination?.totalItems || items.length);

    if (hasChartFilter) {
      mobileCount.textContent = `${displayItems.length.toLocaleString()}/${items.length.toLocaleString()}건`;
    } else {
      mobileCount.textContent = total > items.length && items.length > 0
        ? `${items.length.toLocaleString()}/${total.toLocaleString()}건`
        : `${total.toLocaleString()}건`;
    }
    mobileAmount.innerHTML = formatCurrencyTotalsHtml(displayItems);
    const { globalUnconfirmedCount } = store.getState();
    const unconfirmedCount = typeof globalUnconfirmedCount === 'number'
      ? globalUnconfirmedCount
      : displayItems.filter(isItemUnconfirmed).length;
    const unconfirmedBtn = this.querySelector('#btn-filter-unconfirmed');
    if (unconfirmedBtn) {
      const isUnconfirmedActive = (store.getState().filters?.cancelStatus || '') === 'unconfirmed';
      const shouldShow = unconfirmedCount > 0 || isUnconfirmedActive;
      unconfirmedBtn.style.display = shouldShow ? 'inline-flex' : 'none';
      unconfirmedBtn.textContent = `미확인 ${unconfirmedCount}`;
      unconfirmedBtn.classList.toggle('is-active', isUnconfirmedActive);
      unconfirmedBtn.setAttribute('aria-pressed', String(isUnconfirmedActive));
    }
    const activeCurrFilter = (store.getState().filters?.currency || '').trim();
    mobileAmount.querySelectorAll?.('.currency-total-item[data-filter-type="currency"]')?.forEach((el) => {
      const isActive = Boolean(activeCurrFilter) && (el.dataset?.filterVal || '').trim() === activeCurrFilter;
      el.classList.toggle('is-active', isActive);
      el.setAttribute('aria-pressed', String(isActive));
    });
  }

  updateNetworkStatus(isOnline) {
    let badge = this.querySelector('#offline-indicator');
    if (!badge) {
      badge = document.createElement('div');
      badge.id = 'offline-indicator';
      badge.className = 'network-offline-banner';
      this.querySelector('.app-layout')?.prepend(badge);
    }
    if (isOnline) {
      badge.style.display = 'none';
    } else {
      badge.textContent = '⚡ 오프라인 상태입니다 (캐시된 화면 표시 중)';
      badge.style.display = 'block';
    }
  }

  async loadInitialData() {
    try {
      try {
        const count = await api.getItemCount();
        if (count === 0) {
          const mig = await api.migrateFromLegacyDb();
          if (mig && (mig.itemsMigrated > 0 || mig.optionsMigrated > 0)) {
            console.log(`[Auto-Migrate] Automatically imported ${mig.itemsMigrated} items and ${mig.optionsMigrated} options on startup.`);
          }
        }
      } catch (_) {}

      await this.reloadOptions();
      void this.loadUpdateNotices();

      const searchEl = this.querySelector('#expense-search');
      if (searchEl) {
        searchEl.applyPeriod('this-month', false);
        const initialFilters = searchEl.getFilters();
        store.setFilters(initialFilters);
        searchEl.renderActiveChips();
        this.updateMobileContextStrip();
        await this.reloadItems(initialFilters);
      } else {
        await this.reloadItems();
      }
    } catch (err) {
      console.error('Failed to load initial data:', err);
    }
  }

  shouldSkipRealtimeItemReload(now = Date.now(), windowMs = 300) {
    return Boolean(this._loadAbortController) || (now - this._lastLocalItemReloadAt < windowMs);
  }

  shouldSkipRealtimeOptionReload(now = Date.now(), windowMs = 300) {
    return now - this._lastLocalOptionReloadAt < windowMs;
  }

  updateOptionsUpdateBadge(hasUnread) {
    const unread = Boolean(hasUnread);
    const badge = this.querySelector('#dock-updates-badge');
    if (badge) {
      badge.style.display = unread ? 'inline-flex' : 'none';
    }
    const dockBtn = this.querySelector('#dock-btn-options');
    if (dockBtn) {
      dockBtn.title = unread ? '새 업데이트 안내가 있습니다' : '';
    }
  }

  async loadUpdateNotices() {
    try {
      const { updates, latestVersion } = await api.getUpdates();
      const lastSeen = getLastSeenUpdateVersion();
      const unread = hasUnreadUpdates(updates, lastSeen);
      store.setUpdates(updates, latestVersion, unread);
    } catch (err) {
      console.warn('Failed to load update notices:', err);
    }
  }

  async reloadOptions() {
    const loadEpoch = ++this._optionLoadEpoch;
    this._lastLocalOptionReloadAt = Date.now();
    try {
      const options = await api.getOptions();
      if (loadEpoch === this._optionLoadEpoch) {
        store.setOptions(options);
        this._lastLocalOptionReloadAt = Date.now();
      }
    } catch (err) {
      console.error('Failed to reload options:', err);
    }
  }

  syncEarliestLoadedMonthFromSearch() {
    const searchEl = this.querySelector('#expense-search');
    if (
      searchEl &&
      searchEl.activePeriod !== 'all' &&
      searchEl.activePeriod !== 'custom' &&
      searchEl.currentYear &&
      searchEl.currentMonth
    ) {
      this._earliestLoadedMonth = { year: searchEl.currentYear, month: searchEl.currentMonth };
    } else {
      this._earliestLoadedMonth = null;
    }
    this.syncPreviousMonthTarget();
  }

  syncPreviousMonthTarget() {
    const listEl = this.querySelector('#expense-list');
    const searchEl = this.querySelector('#expense-search');
    if (!listEl || !searchEl || typeof searchEl.getPreviousMonth !== 'function') return;
    if (this._earliestLoadedMonth) {
      listEl.setPreviousMonthTarget(
        searchEl.getPreviousMonth(this._earliestLoadedMonth.year, this._earliestLoadedMonth.month)
      );
    } else {
      listEl.setPreviousMonthTarget(null);
    }
  }

  async handleLoadPrevMonth() {
    const searchEl = this.querySelector('#expense-search');
    const { pagination, filters } = store.getState();
    if (!searchEl || !this._earliestLoadedMonth || pagination?.isLoadingMore || this._loadAbortController) return;

    const prev = searchEl.getPreviousMonth(this._earliestLoadedMonth.year, this._earliestLoadedMonth.month);
    const prevRange = searchEl.getMonthRange(prev.year, prev.month);
    const prevFilters = { ...(filters || {}), date: prevRange };

    if (this._silentLoadAbortController) {
      this._silentLoadAbortController.abort();
      this._silentLoadAbortController = null;
    }

    const loadEpoch = ++this._itemLoadEpoch;
    store.setPagination({ isLoadingMore: true });

    try {
      let page = 1;
      let totalPages = 1;
      const fetchedItems = [];
      do {
        const result = await api.getItemsPage(prevFilters, page, 1000, this._currentSort);
        if (loadEpoch !== this._itemLoadEpoch) return;
        fetchedItems.push(...(Array.isArray(result.items) ? result.items : []));
        totalPages = result.totalPages || 1;
        page += 1;
      } while (page <= totalPages);

      const currentItems = Array.isArray(store.getState().items) ? store.getState().items : [];
      const existingIds = new Set(currentItems.map((i) => String(i.id)));
      const uniqueNew = fetchedItems.filter((i) => !existingIds.has(String(i.id)));

      this._earliestLoadedMonth = prev;
      this.syncPreviousMonthTarget();
      this.updateMobileContextStrip();

      const nextTotal = (store.getState().pagination?.totalItems || currentItems.length) + uniqueNew.length;
      store.appendItems(uniqueNew, {
        totalItems: nextTotal,
        hasMore: false,
        isLoadingMore: false
      });

      const modeToast = this.querySelector('#mode-toast');
      if (modeToast) {
        modeToast.showMessage(
          uniqueNew.length > 0
            ? `📅 ${prev.year}년 ${prev.month}월 ${uniqueNew.length.toLocaleString()}건 불러옴`
            : `📅 ${prev.year}년 ${prev.month}월 내역이 없습니다`
        );
      }
    } catch (err) {
      console.error('Failed to load previous month items:', err);
      store.setPagination({ isLoadingMore: false });
    }
  }

  async reloadItems(filters) {
    if (this._loadAbortController) this._loadAbortController.abort();
    if (this._silentLoadAbortController) {
      this._silentLoadAbortController.abort();
      this._silentLoadAbortController = null;
    }

    const loadEpoch = ++this._itemLoadEpoch;
    const controller = new AbortController();
    this._loadAbortController = controller;
    this._pendingRealtimeItemReload = false;
    this._lastLocalItemReloadAt = Date.now();

    try {
      store.setLoading(true, { loaded: 0, total: 0, percent: 0, message: '데이터를 불러오는 중입니다...' });
      const activeFilters = filters || store.getState().filters;
      const [result, unconfirmedCount] = await Promise.all([
        api.getItemsPage(activeFilters, 1, 1000, this._currentSort, controller.signal),
        api.getUnconfirmedCancellationCount(controller.signal).catch((err) => {
          if (err?.name === 'AbortError') throw err;
          return null;
        })
      ]);

      if (!controller.signal.aborted && loadEpoch === this._itemLoadEpoch) {
        this.syncEarliestLoadedMonthFromSearch();
        this.updateMobileContextStrip();
        store.setGlobalUnconfirmedCount(unconfirmedCount);
        store.setItems(result.items);
        store.setPagination({
          page: result.page,
          perPage: result.perPage,
          totalItems: result.totalItems,
          totalPages: result.totalPages,
          hasMore: result.page < result.totalPages,
          isLoadingMore: false
        });
        this._lastLocalItemReloadAt = Date.now();

        const total = result.totalItems;
        const msg = total > 1000
          ? `1,000 / ${total.toLocaleString()}건 로딩 완료 (스크롤하여 더 보기)`
          : `${total.toLocaleString()}건 로딩 완료`;

        store.setLoading(false, {
          loaded: result.items.length,
          total,
          percent: 100,
          message: msg
        });
      }
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error('Failed to reload items:', err);
      if (loadEpoch === this._itemLoadEpoch) store.setLoading(false);
    } finally {
      if (this._loadAbortController === controller) {
        this._loadAbortController = null;
        if (this._pendingRealtimeItemReload) {
          this._pendingRealtimeItemReload = false;
          this.silentReloadItems();
        }
      }
    }
  }

  async silentReloadItems() {
    if (this._loadAbortController) {
      this._pendingRealtimeItemReload = true;
      return;
    }
    if (this._silentLoadAbortController) this._silentLoadAbortController.abort();

    const loadEpoch = ++this._itemLoadEpoch;
    const controller = new AbortController();
    this._silentLoadAbortController = controller;

    try {
      const activeFilters = store.getState().filters;
      const [result, unconfirmedCount] = await Promise.all([
        api.getItemsPage(activeFilters, 1, 1000, this._currentSort, controller.signal),
        api.getUnconfirmedCancellationCount(controller.signal).catch((err) => {
          if (err?.name === 'AbortError') throw err;
          return null;
        })
      ]);
      if (!controller.signal.aborted && loadEpoch === this._itemLoadEpoch) {
        store.setGlobalUnconfirmedCount(unconfirmedCount);
        store.setItems(result.items);
        store.setPagination({
          page: result.page,
          perPage: result.perPage,
          totalItems: result.totalItems,
          totalPages: result.totalPages,
          hasMore: result.page < result.totalPages,
          isLoadingMore: false
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      console.warn('[Realtime Sync] Silent background refresh error:', err);
    } finally {
      if (this._silentLoadAbortController === controller) {
        this._silentLoadAbortController = null;
      }
    }
  }

  async handleLoadMore() {
    const { pagination, filters } = store.getState();
    if (!pagination.hasMore || pagination.isLoadingMore || this._loadAbortController) return;

    if (this._silentLoadAbortController) {
      this._silentLoadAbortController.abort();
      this._silentLoadAbortController = null;
    }
    const loadEpoch = ++this._itemLoadEpoch;
    const nextPage = pagination.page + 1;
    store.setPagination({ isLoadingMore: true });

    try {
      const result = await api.getItemsPage(filters || {}, nextPage, pagination.perPage, this._currentSort);
      if (loadEpoch === this._itemLoadEpoch) {
        store.appendItems(result.items, {
          page: result.page,
          perPage: result.perPage,
          totalItems: result.totalItems,
          totalPages: result.totalPages,
          hasMore: result.page < result.totalPages,
          isLoadingMore: false
        });
      }
    } catch (err) {
      console.error('Failed to load more items:', err);
      store.setPagination({ isLoadingMore: false });
    }
  }

  async handleLoadAll() {
    const { pagination, filters } = store.getState();
    if (!pagination.hasMore || pagination.isLoadingMore) return;

    if (this._silentLoadAbortController) {
      this._silentLoadAbortController.abort();
      this._silentLoadAbortController = null;
    }
    const loadEpoch = ++this._itemLoadEpoch;
    const activeFilters = filters || {};
    const total = pagination.totalItems;

    store.setLoading(true, {
      loaded: store.getState().items.length,
      total,
      percent: Math.min(100, Math.round((store.getState().items.length / total) * 100)),
      message: '전체 데이터 불러오는 중...'
    });

    try {
      while (loadEpoch === this._itemLoadEpoch && store.getState().pagination?.hasMore) {
        const { pagination: p } = store.getState();
        const result = await api.getItemsPage(activeFilters, p.page + 1, p.perPage, this._currentSort);
        if (loadEpoch !== this._itemLoadEpoch) break;

        store.appendItems(result.items, {
          page: result.page,
          perPage: result.perPage,
          totalItems: result.totalItems,
          totalPages: result.totalPages,
          hasMore: result.page < result.totalPages,
          isLoadingMore: false
        });

        const currentCount = store.getState().items.length;
        const percent = Math.min(100, Math.round((currentCount / total) * 100));
        store.setLoadingProgress({
          loaded: currentCount,
          total,
          percent,
          message: `전체 데이터 로딩 중... ${currentCount.toLocaleString()} / ${total.toLocaleString()} (${percent}%)`
        });

        if (result.page >= result.totalPages) break;
      }
    } catch (err) {
      console.error('Failed to load all items:', err);
    } finally {
      if (loadEpoch === this._itemLoadEpoch) store.setLoading(false);
    }
  }

  handleChartSelectedDateChanged(date) {
    const nextDate = date || null;
    const prevDate = this._prevChartSelectedDate;
    this._prevChartSelectedDate = nextDate;
    if (nextDate === prevDate) return;

    const curSort = store.getState().sort || { field: null, order: 'desc' };

    if (nextDate !== null) {
      if (prevDate === null) {
        this._sortBeforeChartDate = { field: curSort.field || null, order: curSort.order || 'desc' };
      }
      if (curSort.field !== 'price' || curSort.order !== 'desc') {
        this.handleSortChanged({ field: 'price', order: 'desc' });
      }
      return;
    }

    if (this._sortBeforeChartDate) {
      const prevSort = this._sortBeforeChartDate;
      this._sortBeforeChartDate = null;
      if (curSort.field !== prevSort.field || curSort.order !== prevSort.order) {
        this.handleSortChanged(prevSort);
      }
    }
  }

  async handleSortChanged({ field, order }) {
    this._currentSort = toPocketBaseSort(field, order);
    store.setSort(field, order);
    await this.reloadItems();
  }

  async handleSearch(filters) {
    await this.reloadItems(filters);
  }

  async runCrudAction(actionFn, { reload = 'items', errorLabel = '작업 실패', toastMessage = null, onFinally = null } = {}) {
    try {
      const result = await actionFn();
      if (reload === 'items') await this.reloadItems();
      else if (reload === 'options') await this.reloadOptions();
      if (toastMessage) {
        const msg = typeof toastMessage === 'function' ? toastMessage(result) : toastMessage;
        if (msg) this.querySelector('#mode-toast')?.showMessage(msg);
      }
    } catch (err) {
      alert(`${errorLabel}: ${err.message}`);
    } finally {
      onFinally?.();
    }
  }

  async handleAddItem(itemData) {
    const addEl = this.querySelector('#expense-add');
    await this.runCrudAction(
      async () => {
        const res = await api.addItem(itemData);
        store.closeAddModal();
        return res;
      },
      {
        errorLabel: '항목 추가 실패',
        toastMessage: '✓ 추가 완료',
        onFinally: () => addEl?.setSubmittingState(false)
      }
    );
  }

  async handleAddInstallment(installmentData) {
    const addEl = this.querySelector('#expense-add');
    await this.runCrudAction(
      async () => {
        const res = await api.addInstallment(installmentData);
        store.closeAddModal();
        return res;
      },
      {
        errorLabel: '할부 등록 실패',
        toastMessage: (res) => `💳 할부 ${res.months}건 등록 완료`,
        onFinally: () => addEl?.setSubmittingState(false)
      }
    );
  }

  async handleSaveItem(itemData) {
    await this.runCrudAction(
      () => api.updateItem(itemData.id, itemData),
      { errorLabel: '항목 수정 실패' }
    );
  }

  async handleUnlinkReverseItem({ sourceId, targetId } = {}) {
    const cleanSourceId = String(sourceId || '').trim();
    const cleanTargetId = String(targetId || '').trim();
    if (!cleanSourceId || !cleanTargetId) return;

    await this.runCrudAction(
      async () => {
        const items = store.getState().items || [];
        let sourceItem = items.find((item) => String(item?.id || '').trim() === cleanSourceId);
        if (!sourceItem) {
          sourceItem = await api.getItem(cleanSourceId);
        }
        const nextLinkedIds = parseLinkedItemIds(sourceItem?.linked_item_ids)
          .filter((id) => id !== cleanTargetId);
        return api.updateItemLinkedIds(cleanSourceId, serializeLinkedItemIds(nextLinkedIds));
      },
      {
        errorLabel: '연결 해제 실패',
        toastMessage: '🔗 연결이 해제되었습니다'
      }
    );
  }

  async handleToggleCancellationConfirmed({ id, confirmed } = {}) {
    const cleanId = String(id || '').trim();
    if (!cleanId) return;

    await this.runCrudAction(
      () => api.toggleCancellationConfirmed(cleanId, Boolean(confirmed)),
      {
        errorLabel: '취소 확인 변경 실패',
        toastMessage: confirmed ? '✓ 취소 확인 완료' : '↩️ 취소 확인 해제'
      }
    );
  }

  async handleToggleItemUnconfirmed({ id, unconfirmed } = {}) {
    const cleanId = String(id || '').trim();
    if (!cleanId) return;

    await this.runCrudAction(
      () => api.toggleItemUnconfirmed(cleanId, Boolean(unconfirmed)),
      {
        errorLabel: '확정 상태 변경 실패',
        toastMessage: unconfirmed ? '⏳ 미확정으로 변경됨' : '✓ 확정 완료'
      }
    );
  }

  async handleConvertToInstallment(installmentData) {
    await this.runCrudAction(
      () => api.addInstallment(installmentData),
      {
        errorLabel: '할부 전환 실패',
        toastMessage: (res) => `💳 할부 ${res.months}건으로 전환 완료`
      }
    );
  }

  async handleDeleteItem(id) {
    await this.runCrudAction(
      () => api.deleteItem(id),
      { errorLabel: '항목 삭제 실패' }
    );
  }

  async handleDeleteInstallment(detail) {
    await this.runCrudAction(
      () => api.deleteInstallment(detail),
      {
        errorLabel: '할부 삭제 실패',
        toastMessage: (res) => `🗑️ 할부 내역 ${res.deletedCount}건 삭제 완료`
      }
    );
  }

  async handleAddOption({ category, option }) {
    const normCat = String(category || '').toLowerCase() === 'country' ? 'currency' : String(category || '').toLowerCase();
    const existing = (store.getState().options || []).filter((o) => {
      const c = String(o.category || '').toLowerCase();
      return normCat === 'currency' ? (c === 'currency' || c === 'country') : c === normCat;
    });
    const maxOrder = existing.reduce((max, o) => Math.max(max, Number(o.sort_order) || 0), 0);
    const nextOrder = Math.max(maxOrder, existing.length) + 1;

    await this.runCrudAction(
      () => api.addOption(category, option, nextOrder),
      { reload: 'options', errorLabel: '옵션 추가 실패' }
    );
  }

  async handleReorderOptions({ updates }) {
    await this.runCrudAction(
      () => api.reorderOptions(updates),
      { reload: 'options', errorLabel: '옵션 순서 변경 실패' }
    );
  }

  async handleDeleteOption(id) {
    await this.runCrudAction(
      () => api.deleteOption(id),
      { reload: 'options', errorLabel: '옵션 삭제 실패' }
    );
  }
}

customElements.define('expense-app', ExpenseApp);
