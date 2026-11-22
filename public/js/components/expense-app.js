import { api, exportToCsv, exportDb, formatCurrencyTotalsHtml, getTodayLocalDate, fetchAllItemsForExport, filterItemsByKinds } from '../api.js';
import { store } from '../store.js';
import './mode-toast.js';
import './loading-progress-bar.js';
import './expense-modal.js';
import './expense-options.js';
import './expense-add.js';
import './expense-search.js';
import './expense-list.js';
import './expense-stats.js';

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

        <!-- Centered Animated Alert Toast -->
        <mode-toast id="mode-toast"></mode-toast>

        <!-- Edit Item Modal -->
        <expense-modal id="expense-modal"></expense-modal>

        <!-- Category Options Modal -->
        <expense-options id="expense-options"></expense-options>

        <!-- Unified Add Expense Modal (Manual + AI Extraction Tabs) -->
        <expense-add id="expense-add"></expense-add>

        <!-- Main Workspace Container -->
        <div class="workspace-container">
          <!-- Main Content Area -->
          <main class="main-content">
            <!-- Classic Desktop Header Bar (Pilot fallback only when data-layout="desktop") -->
            <header class="app-desktop-header" id="app-desktop-header">
              <div class="desktop-header-left">
                <div class="desktop-header-brand">
                  <span class="desktop-brand-title">ExpenseTracker</span>
                  <span class="realtime-status-dot connecting" id="realtime-dot-desktop-header" title="실시간 동기화 연결 중..."></span>
                </div>
              </div>

              <div class="desktop-header-center">
                <button type="button" class="btn-desktop-add" id="btn-open-add-desktop" title="새 지출 추가 [Shift+Enter]">
                  <svg class="mode-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <line x1="12" y1="5" x2="12" y2="19"></line>
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                  </svg>
                  <span>추가</span>
                </button>
              </div>

              <div class="desktop-header-tools">
                <button type="button" class="btn-layout-switch" id="btn-switch-unified-layout" title="통합 화면(Unified UX)으로 전환">📱 통합 UI</button>
                <button type="button" class="btn-header-action" id="btn-toggle-stats-desktop" title="지출 분석 통계 (Stats)">📊</button>
                <button type="button" class="btn-header-action" id="btn-open-options-desktop" title="옵션 및 사용자 설정 (Settings)">⚙️</button>
                <button type="button" class="theme-pill-switch is-dark" id="theme-toggle-switch-desktop" role="switch" aria-checked="true" aria-label="다크/라이트 모드 전환" title="테마 전환 [Alt+L]">
                  <span class="switch-track">
                    <span class="switch-icon switch-sun" aria-hidden="true">☀️</span>
                    <span class="switch-thumb"></span>
                    <span class="switch-icon switch-moon" aria-hidden="true">🌙</span>
                  </span>
                </button>
              </div>
            </header>

            <!-- Loading Progress Bar -->
            <loading-progress-bar id="loading-progress-bar"></loading-progress-bar>

            <!-- Always-Visible Unified Context Strip (Month Nav, Sort, Summary Hero Bar, Active Chips) -->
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
                  </div>
                  <div class="mobile-summary-amount" id="mobile-summary-amount">0</div>
                </div>
                <div class="mobile-active-chips-bar" id="mobile-active-chips-bar" style="display: none;"></div>
              </div>
            </div>

            <!-- Clickable Month Picker Popover -->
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

            <!-- Mobile Bottom Sheet Backdrop -->
            <div class="mobile-sheet-backdrop" id="mobile-sheet-backdrop"></div>

            <!-- Search Control Strip (Inline on Desktop fallback, Bottom Sheet on Unified) -->
            <section class="controls-section">
              <div class="mode-container mode-search" id="search-section">
                <expense-search id="expense-search"></expense-search>
              </div>
            </section>

            <!-- Collapsible Visual Spending Analytics -->
            <expense-stats id="expense-stats"></expense-stats>

            <!-- Items Table / Cards Section -->
            <section class="list-section">
              <expense-list id="expense-list"></expense-list>
            </section>

            <!-- Unified Thumb-Zone Bottom Navigation Dock (설정 / 통계 / 검색 / 추가) -->
            <nav class="mobile-bottom-dock" id="mobile-bottom-dock" aria-label="메인 탐색">
              <button type="button" class="dock-item" id="dock-btn-options" data-dock="options">
                <svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="3"></circle>
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
                </svg>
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

            <!-- Sticky Bottom Summary Bar -->
            <footer class="bottom-bar mode-search" id="bottom-bar">
              <div class="summary-display">
                <span class="summary-label" id="summary-label">지출 합계 (Total):</span>
                <span class="summary-amount" id="summary-amount">0</span>
              </div>
              <button type="button" class="btn-hide-summary" id="btn-hide-summary" title="지출 합계 창 숨기기 (Alt+H)">&times;</button>
            </footer>

            <!-- Compact Floating Reveal Trigger when Hidden -->
            <div class="summary-reveal-bar" id="summary-reveal-bar" style="display: none;">
              <button type="button" class="btn-reveal-summary" id="btn-reveal-summary" title="지출 합계 창 표시 (Alt+H)">
                💰 지출 합계 보기 ▲
              </button>
            </div>
          </main>
        </div>
      </div>
    `;

    this.bindEvents();
    this.subscribeStore();
    await this.loadInitialData();

    // Connect Realtime SSE sync across devices
    this._unsubscribeRealtime = api.subscribeRealtime(
      (event) => {
        if (event && event.record) {
          if (event.record.collectionName === 'options') {
            if (this._realtimeOptionDebounceTimer) clearTimeout(this._realtimeOptionDebounceTimer);
            this._realtimeOptionDebounceTimer = setTimeout(() => {
              if (this.shouldSkipRealtimeOptionReload()) return;
              this.reloadOptions();
            }, 120);
          } else {
            if (this._realtimeItemDebounceTimer) clearTimeout(this._realtimeItemDebounceTimer);
            this._realtimeItemDebounceTimer = setTimeout(() => {
              if (this.shouldSkipRealtimeItemReload()) {
                if (this._loadAbortController) {
                  this._pendingRealtimeItemReload = true;
                }
                return;
              }
              this.silentReloadItems();
            }, 120);
          }
        }
      },
      (status) => {
        store.setRealtimeStatus(status);
      },
      () => {
        // Catch-up refresh on device wake / reconnect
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
    if (this._unsubscribeRealtime) {
      this._unsubscribeRealtime();
    }
    if (this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown);
    }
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
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  subscribeStore() {
    // Summary bar visibility state
    this._unsubs.push(
      store.subscribe('isSummaryHidden', (isHidden) => {
        this.updateSummaryBarVisibility(isHidden);
      })
    );

    // Mobile search drawer open/closed state
    this._unsubs.push(
      store.subscribe('isMobileFormOpen', (isOpen) => {
        const controls = this.querySelector('.controls-section');
        if (controls) {
          controls.classList.toggle('mobile-expanded', Boolean(isOpen));
        }
      })
    );

    // Mobile bottom sheet & dock state
    this._unsubs.push(
      store.subscribe('mobileActiveSheet', (sheet) => {
        this.updateMobileDock(sheet);
        if (sheet === 'search') {
          this.querySelector('#expense-search')?.onSpotlightOpen?.();
        }
        this.syncMobileOverlayLock();
      })
    );

    this._unsubs.push(
      store.subscribe('editItem', () => {
        this.syncMobileOverlayLock();
      })
    );

    this._unsubs.push(
      store.subscribe('isOptionsOpen', () => {
        this.updateMobileDock(store.getState().mobileActiveSheet);
        this.syncMobileOverlayLock();
      })
    );

    this._unsubs.push(
      store.subscribe('layoutMode', () => {
        this.updateMobileDock(store.getState().mobileActiveSheet);
        this.syncMobileOverlayLock();
        this.closeMonthPicker();
      })
    );

    this._unsubs.push(
      store.subscribe('isAddModalOpen', (isOpen) => {
        const open = Boolean(isOpen);
        this.querySelector('#btn-open-add-desktop')?.classList.toggle('active', open);
        this.querySelector('#dock-btn-add')?.classList.toggle('active', open);
        this.updateMobileDock(store.getState().mobileActiveSheet);
        this.syncMobileOverlayLock();
      })
    );

    // Sync sort indicator in mobile context strip
    this._unsubs.push(
      store.subscribe('sort', (sortState) => {
        this.updateMobileSortLabel(sortState);
      })
    );

    // Sync mobile context strip whenever filters update
    this._unsubs.push(
      store.subscribe('filters', () => {
        this.updateMobileContextStrip();
      })
    );

    // Summary amount updates
    const onSummaryChange = () => this.updateSummaryBar();
    this._unsubs.push(store.subscribe('items', onSummaryChange));
    this._unsubs.push(store.subscribe('pagination', onSummaryChange));
    this._unsubs.push(store.subscribe('chartSelectedKinds', onSummaryChange));

    // Stats active button state
    this._unsubs.push(
      store.subscribe('isStatsOpen', (isOpen) => {
        this.querySelector('#btn-toggle-stats-desktop')?.classList.toggle('active', isOpen);
        this.querySelector('#btn-toggle-stats-mobile')?.classList.toggle('active', isOpen);
      })
    );

    // Online status
    this._unsubs.push(
      store.subscribe('isOnline', (isOnline) => {
        this.updateNetworkStatus(isOnline);
      })
    );

    // Realtime connection status
    this._unsubs.push(
      store.subscribe('realtimeStatus', (status) => {
        this.updateRealtimeIndicator(status);
      })
    );

    this._unsubs.push(
      store.subscribe('activeTheme', (activeTheme) => {
        const sw = this.querySelector('#theme-toggle-switch-desktop');
        if (sw) {
          const isDark = activeTheme === 'dark';
          sw.classList.toggle('is-dark', isDark);
          sw.setAttribute('aria-checked', String(isDark));
        }
      })
    );
  }

  bindEvents() {
    // Unified Add Expense Modal trigger (Classic Desktop header)
    this.querySelector('#btn-open-add-desktop')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.openAddModal();
    });

    // Options Modal trigger (Classic Desktop header)
    this.querySelector('#btn-open-options-desktop')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.openOptionsModal();
    });

    // Pilot layout switcher (Desktop -> Unified)
    this.querySelector('#btn-switch-unified-layout')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.setLayoutMode('unified');
      this.querySelector('#mode-toast')?.showMessage('📱 통합 UX 화면으로 전환');
    });

    this.querySelector('#theme-toggle-switch-desktop')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.handleThemeToggle();
    });

    // Stats Toggle triggers
    const toggleStats = (e) => {
      if (e) e.stopPropagation();
      store.toggleStats();
    };
    this.querySelector('#btn-toggle-stats-desktop')?.addEventListener('click', toggleStats);
    this.querySelector('#btn-toggle-stats-mobile')?.addEventListener('click', () => {
      const { isStatsOpen, isOptionsOpen, isAddModalOpen, mobileActiveSheet } = store.getState();
      if (isOptionsOpen) store.closeOptionsModal();
      if (isAddModalOpen) store.closeAddModal();
      if (mobileActiveSheet !== 'none') store.closeMobileSheets();

      const scrolledFarDown = typeof window !== 'undefined' && (window.scrollY || 0) > 180;
      if (!isStatsOpen) {
        store.setStatsOpen(true);
        if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } else if (scrolledFarDown && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        store.setStatsOpen(false);
      }
    });

    // Unified Bottom Navigation Dock (통계 / 설정 / 검색 / 추가)
    this.querySelector('#dock-btn-options')?.addEventListener('click', () => {
      if (store.getState().isOptionsOpen) {
        store.closeOptionsModal();
      } else {
        store.openOptionsModal();
      }
    });

    this.querySelector('#dock-btn-filter')?.addEventListener('click', () => {
      const { mobileActiveSheet, isOptionsOpen } = store.getState();
      if (isOptionsOpen) store.closeOptionsModal();
      if (mobileActiveSheet === 'search') {
        store.closeMobileSheets();
      } else {
        store.openMobileSheet('search');
      }
    });

    this.querySelector('#dock-btn-add')?.addEventListener('click', () => {
      store.toggleAddModal();
    });

    // Mobile Sheet Backdrop dismiss
    this.querySelector('#mobile-sheet-backdrop')?.addEventListener('click', () => {
      store.closeMobileSheets();
    });

    // Unified Context Strip Controls & Clickable Month Picker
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
    this.addEventListener('toggle-month-picker', () => {
      this.toggleMonthPicker();
    });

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
      if (!monthBtn) return;
      const monthNum = Number(monthBtn.dataset.pickerMonth);
      if (monthNum >= 1 && monthNum <= 12) {
        this.querySelector('#expense-search')?.setYearMonth(this._pickerYear, monthNum, true);
        this.closeMonthPicker();
        this.updateMobileContextStrip();
      }
    });
    this.querySelector('#mobile-month-input')?.addEventListener('change', (e) => {
      const match = /^(\d{4})-(\d{2})$/.exec((e.target?.value || '').trim());
      if (match) {
        const y = Number(match[1]);
        const m = Number(match[2]);
        this.querySelector('#expense-search')?.setYearMonth(y, m, true);
        this.closeMonthPicker();
        this.updateMobileContextStrip();
      }
    });
    this._onDocClickForPicker = (e) => {
      if (!this._isMonthPickerOpen) return;
      if (
        e.target.closest('#mobile-month-picker') ||
        e.target.closest('#mobile-month-label') ||
        e.target.closest('#month-label')
      ) {
        return;
      }
      this.closeMonthPicker();
    };
    document.addEventListener('click', this._onDocClickForPicker);

    this.querySelector('#mobile-prev-sort')?.addEventListener('click', () => {
      this.cycleMobileSort(-1);
    });
    this.querySelector('#btn-mobile-sort')?.addEventListener('click', () => {
      this.cycleMobileSort(1);
    });
    this.querySelector('#mobile-next-sort')?.addEventListener('click', () => {
      this.cycleMobileSort(1);
    });
    this.querySelector('#mobile-active-chips-bar')?.addEventListener('click', (e) => {
      const chipClose = e.target.closest('.btn-chip-remove');
      if (chipClose && chipClose.dataset.type) {
        this.querySelector('#expense-search')?.clearFilter(chipClose.dataset.type);
        this.updateMobileContextStrip();
        return;
      }
      if (e.target.closest('#btn-mobile-clear-all-chips')) {
        this.querySelector('#expense-search')?.resetFilters();
        this.updateMobileContextStrip();
      }
    });

    // Reset mobile sheet state when resizing back to classic desktop
    if (typeof window !== 'undefined' && window.matchMedia) {
      this._mobileMql = window.matchMedia('(max-width: 768px)');
      this._onViewportChange = (e) => {
        if (!e.matches && !store.isUnifiedLayout() && store.getState().mobileActiveSheet !== 'none') {
          store.setState({ isMobileFormOpen: false, mobileActiveSheet: 'none' });
        }
        this.syncMobileOverlayLock();
      };
      this._mobileMql.addEventListener?.('change', this._onViewportChange);
    }

    // Bottom Summary Bar Hide & Reveal Triggers
    this.querySelector('#btn-hide-summary')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.setSummaryHidden(true);
    });
    this.querySelector('#btn-reveal-summary')?.addEventListener('click', (e) => {
      e.stopPropagation();
      store.setSummaryHidden(false);
    });

    // Custom Component Events
    this.addEventListener('search-items', (e) => this.handleSearch(e.detail));
    this.addEventListener('add-item', (e) => this.handleAddItem(e.detail));
    this.addEventListener('add-installment', (e) => this.handleAddInstallment(e.detail));
    this.addEventListener('save-item', (e) => this.handleSaveItem(e.detail));
    this.addEventListener('convert-to-installment', (e) => this.handleConvertToInstallment(e.detail));
    this.addEventListener('delete-item', (e) => this.handleDeleteItem(e.detail.id));
    this.addEventListener('delete-installment', (e) => this.handleDeleteInstallment(e.detail));
    this.addEventListener('add-option', (e) => this.handleAddOption(e.detail));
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
      if (e.detail?.success) {
        modeToast.showMessage(`✓ ${e.detail.value}`);
      } else {
        modeToast.showMessage('⚠️ 복사 실패');
      }
    });
    this.addEventListener('migration-completed', async () => {
      await this.reloadOptions();
      const searchEl = this.querySelector('#expense-search');
      if (searchEl) {
        searchEl.applyPeriod('this-month');
      } else {
        await this.reloadItems({});
      }
    });

    this.addEventListener('reset-filters', () => {
      this.querySelector('#expense-search')?.resetFilters();
    });

    this.addEventListener('search-state-changed', () => {
      this.updateMobileContextStrip();
    });

    // Progressive pagination & previous-month tail loader events
    this.addEventListener('load-more-items', () => this.handleLoadMore());
    this.addEventListener('load-all-items', () => this.handleLoadAll());
    this.addEventListener('load-prev-month', () => this.handleLoadPrevMonth());
    this.addEventListener('sort-changed', (e) => this.handleSortChanged(e.detail));
    this.addEventListener('export-csv', () => this.exportCsv());

    // Handle Data Reset & Factory Initialization
    this.addEventListener('data-reset', async (e) => {
      await this.reloadOptions();
      const searchEl = this.querySelector('#expense-search');
      if (searchEl) {
        searchEl.applyPeriod('this-month');
      } else {
        await this.reloadItems({});
      }
      const modeToast = this.querySelector('#mode-toast');
      if (modeToast) {
        const msg = e.detail?.mode === 'reset_all' ? '전체 초기화 완료' : '전체 삭제 완료';
        modeToast.showMessage(msg);
      }
    });

    // Badge filter event (interactive chips from list and stats)
    this.addEventListener('filter-by-badge', (e) => {
      const { type, value } = e.detail;
      const searchEl = this.querySelector('#expense-search');
      if (searchEl) {
        if (store.isUnifiedLayout()) {
          store.closeMobileSheets();
        }
        searchEl.setFilter(type, value);
        this.updateMobileContextStrip();
      }
    });

    // Network Online / Offline Detection
    window.addEventListener('online', () => store.setIsOnline(true));
    window.addEventListener('offline', () => store.setIsOnline(false));

    // Global Window Drag & Drop for DB file migration
    let dragCounter = 0;
    const dropOverlay = this.querySelector('#global-drop-overlay');

    this._onDragEnter = (e) => {
      if (store.getState().isAddModalOpen) return;
      if (e.dataTransfer && e.dataTransfer.types && Array.from(e.dataTransfer.types).includes('Files')) {
        dragCounter++;
        if (dropOverlay) dropOverlay.style.display = 'flex';
      }
    };

    this._onDragOver = (e) => {
      if (store.getState().isAddModalOpen) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    this._onDragLeave = (e) => {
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

      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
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

    // Global Keyboard Shortcuts (MacBook / Desktop)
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
      if (pagination?.hasMore) {
        store.setLoading(false);
      }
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

  handleThemeToggle() {
    const newTheme = store.toggleTheme();
    const msg = newTheme === 'dark' ? '🌙 다크 모드' : '☀️ 라이트 모드';
    this.querySelector('#mode-toast')?.showMessage(msg);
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
        return;
      }
      return;
    }

    // 0. Spotlight Search Shortcut (Unified) or inline search focus (Classic Desktop)
    if (
      !editItem &&
      !isOptionsOpen &&
      (
        ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) ||
        (!isInput && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === '/')
      )
    ) {
      e.preventDefault();
      if (!store.isUnifiedLayout()) {
        this.querySelector('#search-memo')?.focus?.();
        return;
      }
      if (store.getState().mobileActiveSheet === 'search') {
        store.closeMobileSheets();
      } else {
        store.openMobileSheet('search');
      }
      return;
    }

    // 1. Shift + Enter -> Open unified Add Expense modal
    if (e.shiftKey && e.key === 'Enter' && !editItem && !isOptionsOpen) {
      e.preventDefault();
      store.openAddModal();
      return;
    }

    // 2. Ctrl/Cmd + Enter -> Execute search query
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !editItem && !isOptionsOpen) {
      e.preventDefault();
      this.querySelector('#expense-search')?.triggerSearch();
      return;
    }

    // 7. Spending Stats & Budget Gauge Toggle: Alt + S
    if (e.altKey && (e.key === 's' || e.key === 'S' || e.key === 'ㄴ')) {
      e.preventDefault();
      store.toggleStats();
      return;
    }

    // 8. 1-Click Excel CSV Export: Alt + E
    if (e.altKey && (e.key === 'e' || e.key === 'E' || e.key === 'ㄷ')) {
      e.preventDefault();
      this.exportCsv();
      return;
    }

    // 9. 1-Click SQLite DB Export: Alt + D
    if (e.altKey && (e.key === 'd' || e.key === 'D' || e.key === 'ㅇ')) {
      e.preventDefault();
      this.exportDb();
      return;
    }

    // 9.5 Toggle Theme (Dark / Light): Alt + L
    if (e.altKey && (e.key === 'l' || e.key === 'L' || e.key === 'ㅣ')) {
      e.preventDefault();
      this.handleThemeToggle();
      return;
    }

    // 10. Toggle Total Amount Bar: Alt + H
    if (e.altKey && (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ')) {
      e.preventDefault();
      store.toggleSummaryHidden();
      return;
    }

    // 11. Escape -> Close Picker, Modals, Collapse Drawer/Sheet, or Reset search filters
    if (e.key === 'Escape') {
      if (this._isMonthPickerOpen) {
        this.closeMonthPicker();
        return;
      }
      if (isOptionsOpen) {
        store.closeOptionsModal();
        return;
      }
      if (editItem) {
        return; // Handled by expense-modal.js
      }
      if (store.getState().mobileActiveSheet !== 'none' || store.getState().isMobileFormOpen) {
        store.closeMobileSheets();
        return;
      }
      this.querySelector('#expense-search')?.resetFilters();
      return;
    }

    // 10. Meta + Backspace (Mac) or Ctrl + Backspace (Windows/Linux, when not typing in an input) -> Delete latest item
    if ((e.metaKey || (e.ctrlKey && !isInput)) && e.key === 'Backspace') {
      e.preventDefault();
      this.querySelector('#expense-list')?.deleteLatest();
      return;
    }
  }

  syncMobileOverlayLock() {
    if (typeof document === 'undefined') return;
    const useUnified = store.isUnifiedLayout();
    const state = store.getState();
    const hasOverlay = useUnified && (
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
    const isAddOpen = Boolean(state.isAddModalOpen);
    const isOptionsOpen = Boolean(state.isOptionsOpen);
    const backdrop = this.querySelector('#mobile-sheet-backdrop');
    if (backdrop) {
      backdrop.classList.toggle('active', activeSheet !== 'none');
    }

    this.querySelector('#btn-toggle-stats-mobile')?.classList.toggle('active', Boolean(state.isStatsOpen));
    this.querySelector('#dock-btn-options')?.classList.toggle('active', isOptionsOpen);
    this.querySelector('#dock-btn-filter')?.classList.toggle('active', activeSheet === 'search');
    this.querySelector('#dock-btn-add')?.classList.toggle('active', isAddOpen);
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
    if (picker) {
      picker.style.display = 'none';
    }
    this._isMonthPickerOpen = false;
    this.querySelector('#mobile-month-label')?.setAttribute('aria-expanded', 'false');
  }

  renderMonthPicker() {
    const yearLabel = this.querySelector('#picker-year-label');
    const grid = this.querySelector('#month-picker-grid');
    const monthInput = this.querySelector('#mobile-month-input');
    const searchEl = this.querySelector('#expense-search');
    if (yearLabel) {
      yearLabel.textContent = `${this._pickerYear}년`;
    }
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
      const months = Array.from({ length: 12 }, (_, idx) => idx + 1);
      grid.innerHTML = months.map((m) => {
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
      const chips = typeof searchEl.getActiveChips === 'function' ? searchEl.getActiveChips() : [];
      const customDateActive = searchEl.activePeriod === 'custom' && searchEl.querySelector('#search-date')?.value.trim();
      const hasDateChip = chips.some((c) => c.key === 'date');
      const badgeCount = chips.length + (customDateActive && !hasDateChip ? 1 : 0);

      if (filterBadge) {
        if (badgeCount > 0) {
          filterBadge.textContent = String(badgeCount);
          filterBadge.style.display = 'inline-flex';
        } else {
          filterBadge.style.display = 'none';
        }
      }

      if (chips.length === 0) {
        chipsBar.innerHTML = '';
        chipsBar.style.display = 'none';
      } else {
        chipsBar.style.display = 'flex';
        chipsBar.innerHTML = `
          ${chips.map(c => `
            <span class="active-filter-chip">
              <span class="chip-label">${c.label}: <strong>${searchEl.escape(c.val)}</strong></span>
              <button type="button" class="btn-chip-remove" data-type="${c.key}" title="필터 삭제">&times;</button>
            </span>
          `).join('')}
          <button type="button" class="btn-clear-all-chips" id="btn-mobile-clear-all-chips">초기화</button>
        `;
      }
    }
  }

  updateMobileSortLabel(sortState) {
    const label = this.querySelector('#mobile-sort-label');
    if (!label) return;
    const s = sortState || store.getState().sort || { field: null, order: 'desc' };
    if (s.field === 'price') {
      label.textContent = s.order === 'asc' ? '금액 낮은순' : '금액 높은순';
    } else if (s.field === 'date') {
      label.textContent = s.order === 'asc' ? '오래된순' : '최신순';
    } else {
      label.textContent = '최신순';
    }
  }

  cycleMobileSort(delta = 1) {
    const sortOptions = [
      { field: 'date', order: 'desc' },
      { field: 'date', order: 'asc' },
      { field: 'price', order: 'desc' },
      { field: 'price', order: 'asc' }
    ];
    const cur = store.getState().sort || { field: null, order: 'desc' };
    const curIdx = sortOptions.findIndex((opt) => (
      cur.field ? (opt.field === cur.field && opt.order === cur.order) : (opt.field === 'date' && opt.order === 'desc')
    ));
    const safeIdx = curIdx >= 0 ? curIdx : 0;
    const step = delta < 0 ? -1 : 1;
    const nextIdx = (safeIdx + step + sortOptions.length) % sortOptions.length;
    this.handleSortChanged(sortOptions[nextIdx]);
  }

  updateSummaryBar() {
    const label = this.querySelector('#summary-label');
    const amount = this.querySelector('#summary-amount');
    const mobileCount = this.querySelector('#mobile-summary-count');
    const mobileAmount = this.querySelector('#mobile-summary-amount');

    const { items, pagination, chartSelectedKinds } = store.getState();
    const hasChartFilter = Array.isArray(chartSelectedKinds);
    const displayItems = hasChartFilter ? filterItemsByKinds(items, chartSelectedKinds) : items;
    const total = hasChartFilter ? displayItems.length : (pagination?.totalItems || items.length);

    if (mobileCount && mobileAmount) {
      if (hasChartFilter) {
        mobileCount.textContent = `${displayItems.length.toLocaleString()}/${items.length.toLocaleString()}건`;
      } else {
        mobileCount.textContent = total > items.length && items.length > 0
          ? `${items.length.toLocaleString()}/${total.toLocaleString()}건`
          : `${total.toLocaleString()}건`;
      }
      mobileAmount.innerHTML = formatCurrencyTotalsHtml(displayItems);
    }

    if (!label || !amount) return;

    if (hasChartFilter) {
      label.innerHTML = `지출 합계 <span class="summary-page-note">(분류 필터 · ${displayItems.length.toLocaleString()} / ${items.length.toLocaleString()}건)</span>:`;
      amount.innerHTML = formatCurrencyTotalsHtml(displayItems);
    } else if (total > items.length && items.length > 0) {
      label.innerHTML = `지출 합계 <span class="summary-page-note">(${items.length.toLocaleString()} / ${total.toLocaleString()}건)</span>:`;
      amount.innerHTML = formatCurrencyTotalsHtml(displayItems);
    } else {
      label.textContent = total > 0 ? `지출 합계 (${total.toLocaleString()}건):` : '지출 합계 (Total):';
      amount.innerHTML = formatCurrencyTotalsHtml(displayItems);
    }
  }

  updateSummaryBarVisibility(isHidden) {
    const bottomBar = this.querySelector('#bottom-bar');
    const revealBar = this.querySelector('#summary-reveal-bar');
    if (!bottomBar || !revealBar) return;

    if (isHidden) {
      bottomBar.style.display = 'none';
      revealBar.style.display = 'block';
    } else {
      bottomBar.style.display = 'flex';
      revealBar.style.display = 'none';
    }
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

  updateRealtimeIndicator(status) {
    const dotDesktop = this.querySelector('#realtime-dot-desktop');
    const dotDesktopHeader = this.querySelector('#realtime-dot-desktop-header');
    const textDesktop = this.querySelector('#realtime-text-desktop');
    const indicatorDesktop = this.querySelector('#realtime-indicator-desktop');

    const statusClasses = ['connected', 'connecting', 'reconnecting', 'disconnected'];
    const activeClass = status || 'connecting';

    const getTooltip = (s) => {
      switch (s) {
        case 'connected': return '실시간 동기화 연결됨 (모든 기기 자동 동기화)';
        case 'connecting': return '실시간 동기화 연결 중...';
        case 'reconnecting': return '실시간 동기화 재연결 중...';
        case 'disconnected': return '실시간 동기화 연결 끊김';
        default: return '실시간 동기화';
      }
    };

    const getLabel = (s) => {
      switch (s) {
        case 'connected': return '실시간';
        case 'connecting': return '연결 중';
        case 'reconnecting': return '재연결';
        case 'disconnected': return '오프라인';
        default: return '동기화';
      }
    };

    const tooltip = getTooltip(activeClass);
    const label = getLabel(activeClass);

    [dotDesktop, dotDesktopHeader].forEach(dot => {
      if (!dot) return;
      statusClasses.forEach(cls => dot.classList.remove(cls));
      dot.classList.add(activeClass);
      dot.setAttribute('title', tooltip);
    });

    if (indicatorDesktop) {
      indicatorDesktop.setAttribute('title', tooltip);
    }
    if (textDesktop) {
      textDesktop.textContent = label;
    }
  }

  async loadInitialData() {
    try {
      // Auto-migrate on initial startup if database is empty and legacy db.sqlite exists
      try {
        const count = await api.getItemCount();
        if (count === 0) {
          const mig = await api.migrateFromLegacyDb();
          if (mig && (mig.itemsMigrated > 0 || mig.optionsMigrated > 0)) {
            console.log(`[Auto-Migrate] Automatically imported ${mig.itemsMigrated} items and ${mig.optionsMigrated} options on startup.`);
          }
        }
      } catch (e) {
        // Continue normally if no legacy database
      }

      await this.reloadOptions();

      // Ensure search bar defaults to 'this month' on initial entry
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
      const prev = searchEl.getPreviousMonth(this._earliestLoadedMonth.year, this._earliestLoadedMonth.month);
      listEl.setPreviousMonthTarget(prev);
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
      const existingIds = new Set(currentItems.map(i => String(i.id)));
      const uniqueNew = fetchedItems.filter(i => !existingIds.has(String(i.id)));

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
        if (uniqueNew.length > 0) {
          modeToast.showMessage(`📅 ${prev.year}년 ${prev.month}월 ${uniqueNew.length.toLocaleString()}건 불러옴`);
        } else {
          modeToast.showMessage(`📅 ${prev.year}년 ${prev.month}월 내역이 없습니다`);
        }
      }
    } catch (err) {
      console.error('Failed to load previous month items:', err);
      store.setPagination({ isLoadingMore: false });
    }
  }

  async reloadItems(filters) {
    if (this._loadAbortController) {
      this._loadAbortController.abort();
    }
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
      const result = await api.getItemsPage(activeFilters, 1, 1000, this._currentSort, controller.signal);

      // Apply results if request was not aborted and remains latest
      if (!controller.signal.aborted && loadEpoch === this._itemLoadEpoch) {
        this.syncEarliestLoadedMonthFromSearch();
        this.updateMobileContextStrip();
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
      if (err.name === 'AbortError') {
        // Request superseded by newer query - safe ignore
        return;
      }
      console.error('Failed to reload items:', err);
      if (loadEpoch === this._itemLoadEpoch) {
        store.setLoading(false);
      }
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
    if (this._silentLoadAbortController) {
      this._silentLoadAbortController.abort();
    }
    const loadEpoch = ++this._itemLoadEpoch;
    const controller = new AbortController();
    this._silentLoadAbortController = controller;

    try {
      const activeFilters = store.getState().filters;
      const result = await api.getItemsPage(activeFilters, 1, 1000, this._currentSort, controller.signal);
      if (!controller.signal.aborted && loadEpoch === this._itemLoadEpoch) {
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
      const activeFilters = filters || {};
      const result = await api.getItemsPage(activeFilters, nextPage, pagination.perPage, this._currentSort);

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
        const nextPage = p.page + 1;
        const result = await api.getItemsPage(activeFilters, nextPage, p.perPage, this._currentSort);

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
      if (loadEpoch === this._itemLoadEpoch) {
        store.setLoading(false);
      }
    }
  }

  async handleSortChanged({ field, order }) {
    if (field === 'price') {
      this._currentSort = order === 'asc' ? '+price,-date,-id' : '-price,-date,-id';
    } else if (field === 'date') {
      this._currentSort = order === 'asc' ? '+date,-id' : '-date,-id';
    } else {
      this._currentSort = '-date,-id';
    }
    store.setSort(field, order);
    await this.reloadItems();
  }

  async handleSearch(filters) {
    await this.reloadItems(filters);
  }

  async handleAddItem(itemData) {
    const addEl = this.querySelector('#expense-add');
    try {
      await api.addItem(itemData);
      store.closeAddModal();
      await this.reloadItems();
      this.querySelector('#mode-toast')?.showMessage('✓ 추가 완료');
    } catch (err) {
      alert(`항목 추가 실패: ${err.message}`);
    } finally {
      addEl?.setSubmittingState(false);
    }
  }

  async handleAddInstallment(installmentData) {
    const addEl = this.querySelector('#expense-add');
    try {
      const res = await api.addInstallment(installmentData);
      store.closeAddModal();
      await this.reloadItems();
      this.querySelector('#mode-toast')?.showMessage(`💳 할부 ${res.months}건 등록 완료`);
    } catch (err) {
      alert(`할부 등록 실패: ${err.message}`);
    } finally {
      addEl?.setSubmittingState(false);
    }
  }

  async handleSaveItem(itemData) {
    try {
      await api.updateItem(itemData.id, itemData);
      await this.reloadItems();
    } catch (err) {
      alert(`항목 수정 실패: ${err.message}`);
    }
  }

  async handleConvertToInstallment(installmentData) {
    try {
      const res = await api.addInstallment(installmentData);
      await this.reloadItems();
      this.querySelector('#mode-toast')?.showMessage(`💳 할부 ${res.months}건으로 전환 완료`);
    } catch (err) {
      alert(`할부 전환 실패: ${err.message}`);
    }
  }

  async handleDeleteItem(id) {
    try {
      await api.deleteItem(id);
      await this.reloadItems();
    } catch (err) {
      alert(`항목 삭제 실패: ${err.message}`);
    }
  }

  async handleDeleteInstallment(detail) {
    try {
      const res = await api.deleteInstallment(detail);
      await this.reloadItems();
      this.querySelector('#mode-toast')?.showMessage(`🗑️ 할부 내역 ${res.deletedCount}건 삭제 완료`);
    } catch (err) {
      alert(`할부 삭제 실패: ${err.message}`);
    }
  }

  async handleAddOption({ category, option }) {
    try {
      await api.addOption(category, option);
      await this.reloadOptions();
    } catch (err) {
      alert(`옵션 추가 실패: ${err.message}`);
    }
  }

  async handleDeleteOption(id) {
    try {
      await api.deleteOption(id);
      await this.reloadOptions();
    } catch (err) {
      alert(`옵션 삭제 실패: ${err.message}`);
    }
  }
}

customElements.define('expense-app', ExpenseApp);
