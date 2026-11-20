import { api, exportToCsv, exportDb, formatCurrency, formatCurrencyTotalsHtml, getTodayLocalDate, fetchAllItemsForExport } from '../api.js';
import { store } from '../store.js';
import './mode-toast.js';
import './loading-progress-bar.js';
import './expense-modal.js';
import './expense-options.js';
import './expense-ai-modal.js';
import './expense-search.js';
import './expense-add.js';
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
    this._currentSort = '-date,-id';
    this._realtimeItemDebounceTimer = null;
    this._realtimeOptionDebounceTimer = null;
    this._lastLocalItemReloadAt = 0;
    this._lastLocalOptionReloadAt = 0;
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

        <!-- Gemini AI Input Modal -->
        <expense-ai-modal id="expense-ai-modal"></expense-ai-modal>

        <!-- Mobile Header Navigation (visible on iPad/iPhone) -->
        <header class="mobile-header">
          <div class="mobile-header-brand">
            <span class="brand-title">ExpenseTracker</span>
            <span class="realtime-status-dot connecting" id="realtime-dot-mobile" title="실시간 동기화 연결 중..."></span>
          </div>
          <div class="mobile-header-tools">
            <button type="button" class="theme-pill-switch theme-pill-switch-mobile is-dark" id="theme-toggle-switch-mobile" role="switch" aria-checked="true" aria-label="다크/라이트 모드 전환" title="라이트 모드 [Alt+L]">
              <span class="switch-track">
                <span class="switch-icon switch-sun" aria-hidden="true">☀️</span>
                <span class="switch-thumb"></span>
                <span class="switch-icon switch-moon" aria-hidden="true">🌙</span>
              </span>
            </button>
            <button type="button" class="btn-header-action" id="btn-open-options-mobile" title="옵션 설정" aria-label="옵션 설정">⚙️</button>
          </div>
        </header>

        <!-- Main Workspace Container -->
        <div class="workspace-container">
          <!-- Main Content Area -->
          <main class="main-content">
            <!-- Desktop Top Header Bar (> 768px) -->
            <header class="app-desktop-header mode-search" id="app-desktop-header">
              <div class="desktop-header-left">
                <div class="desktop-header-brand">
                  <span class="desktop-brand-title">ExpenseTracker</span>
                  <span class="realtime-status-dot connecting" id="realtime-dot-desktop-header" title="실시간 동기화 연결 중..."></span>
                </div>
              </div>

              <div class="desktop-mode-switcher" id="desktop-mode-switcher">
                <button type="button" class="btn-mode-tab desktop-mode-tab active" data-mode="search" title="검색 및 필터 모드 [Shift+Enter]">
                  <svg class="mode-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7"></circle>
                    <line x1="16.5" y1="16.5" x2="22" y2="22"></line>
                  </svg>
                  <span>검색</span>
                </button>
                <button type="button" class="btn-mode-tab desktop-mode-tab" data-mode="add" title="새 지출 추가 모드 [Shift+Enter]">
                  <svg class="mode-tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <line x1="12" y1="5" x2="12" y2="19"></line>
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                  </svg>
                  <span>추가</span>
                </button>
              </div>

              <div class="desktop-header-tools">
                <button type="button" class="btn-header-action" id="btn-toggle-stats-desktop" title="지출 분석 통계 (Stats)">📊</button>
                <button type="button" class="btn-header-action" id="btn-open-options-desktop" title="옵션 및 카테고리 관리 (Settings)">⚙️</button>
                <button type="button" class="theme-pill-switch is-dark" id="theme-toggle-switch-desktop" role="switch" aria-checked="true" aria-label="다크/라이트 모드 전환" title="라이트 모드 [Alt+L]">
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

            <!-- Always-Visible Mobile Context Strip (Month, Period, Sort, Summary, Active Chips) -->
            <div class="mobile-context-strip" id="mobile-context-strip">
              <div class="mobile-context-top">
                <div class="mobile-month-nav">
                  <button type="button" class="btn-month-nav" id="mobile-prev-month" title="이전 달" aria-label="이전 달">◀</button>
                  <span class="mobile-month-label" id="mobile-month-label"></span>
                  <button type="button" class="btn-month-nav" id="mobile-next-month" title="다음 달" aria-label="다음 달">▶</button>
                </div>
                <div class="mobile-summary-pill" id="mobile-summary-pill">
                  <span class="mobile-summary-count" id="mobile-summary-count">0건</span>
                  <span class="mobile-summary-sep">·</span>
                  <span class="mobile-summary-amount" id="mobile-summary-amount">0</span>
                </div>
              </div>
              <div class="mobile-context-controls">
                <div class="mobile-period-pills">
                  <button type="button" class="btn-mobile-period-pill active" data-period="this-month">이번 달</button>
                  <button type="button" class="btn-mobile-period-pill" data-period="last-month">지난 달</button>
                  <button type="button" class="btn-mobile-period-pill" data-period="all">전체</button>
                </div>
                <button type="button" class="btn-mobile-sort" id="btn-mobile-sort" title="정렬 순서 변경">
                  <span id="mobile-sort-label">↕ 최신순</span>
                </button>
              </div>
              <div class="mobile-active-chips-bar" id="mobile-active-chips-bar" style="display: none;"></div>
            </div>

            <!-- Mobile Bottom Sheet Backdrop -->
            <div class="mobile-sheet-backdrop" id="mobile-sheet-backdrop"></div>

            <!-- Mobile Toggle Bar (Kept hidden on mobile in favor of bottom dock) -->
            <div class="mobile-toggle-bar" id="mobile-toggle-bar">
              <button type="button" class="btn-mobile-toggle" id="btn-toggle-mobile-form">
                <span class="btn-toggle-icon" id="mobile-toggle-icon">🔍</span>
                <span class="btn-toggle-label" id="mobile-toggle-label">검색 필터 열기 (Search & Filter)</span>
                <span class="btn-toggle-chevron" id="mobile-toggle-chevron">▼</span>
              </button>
            </div>

            <!-- Search & Add Control Strip (Inline on Desktop, Bottom Sheet on Mobile) -->
            <section class="controls-section">
              <div class="mode-container mode-search" id="search-section">
                <expense-search id="expense-search"></expense-search>
              </div>
              <div class="mode-container mode-add hide" id="add-section">
                <expense-add id="expense-add"></expense-add>
              </div>
            </section>

            <!-- Collapsible Visual Spending Analytics -->
            <expense-stats id="expense-stats"></expense-stats>

            <!-- Items Table / Cards Section -->
            <section class="list-section">
              <expense-list id="expense-list"></expense-list>
            </section>

            <!-- Mobile Thumb-Zone Bottom Navigation Dock (< 768px) -->
            <nav class="mobile-bottom-dock" id="mobile-bottom-dock" aria-label="모바일 탐색">
              <button type="button" class="dock-item active" id="dock-btn-list" data-dock="list">
                <svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="8" y1="6" x2="21" y2="6"></line>
                  <line x1="8" y1="12" x2="21" y2="12"></line>
                  <line x1="8" y1="18" x2="21" y2="18"></line>
                  <line x1="3" y1="6" x2="3.01" y2="6"></line>
                  <line x1="3" y1="12" x2="3.01" y2="12"></line>
                  <line x1="3" y1="18" x2="3.01" y2="18"></line>
                </svg>
                <span class="dock-label">내역</span>
              </button>
              <button type="button" class="dock-item" id="dock-btn-filter" data-dock="filter">
                <span class="dock-icon-wrap">
                  <svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="11" cy="11" r="7"></circle>
                    <line x1="16.5" y1="16.5" x2="21" y2="21"></line>
                  </svg>
                  <span class="dock-badge" id="dock-filter-badge" style="display: none;">0</span>
                </span>
                <span class="dock-label">필터</span>
              </button>
              <button type="button" class="dock-item dock-item-primary" id="dock-btn-add" data-dock="add" aria-label="새 지출 추가">
                <span class="dock-add-pill">
                  <svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <line x1="12" y1="5" x2="12" y2="19"></line>
                    <line x1="5" y1="12" x2="19" y2="12"></line>
                  </svg>
                  <span>추가</span>
                </span>
              </button>
              <button type="button" class="dock-item" id="btn-toggle-stats-mobile" data-dock="stats">
                <svg class="dock-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="18" y1="20" x2="18" y2="10"></line>
                  <line x1="12" y1="20" x2="12" y2="4"></line>
                  <line x1="6" y1="20" x2="6" y2="14"></line>
                </svg>
                <span class="dock-label">통계</span>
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
              if (this.shouldSkipRealtimeItemReload()) return;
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
        this.silentReloadItems();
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
    // Mode changes
    this._unsubs.push(
      store.subscribe('mode', (mode) => {
        const isAdd = mode === 'add';

        // Toggle sections
        this.querySelector('#search-section')?.classList.toggle('hide', isAdd);
        this.querySelector('#add-section')?.classList.toggle('hide', !isAdd);

        // Header & Sidebar mode styling
        const desktopHeader = this.querySelector('#app-desktop-header');
        if (desktopHeader) {
          desktopHeader.classList.toggle('mode-search', !isAdd);
          desktopHeader.classList.toggle('mode-add', isAdd);
        }

        // Header tabs (desktop & mobile)
        this.querySelectorAll('.btn-mode-tab').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.mode === mode);
        });

        // Bottom bar styling
        const bottomBar = this.querySelector('#bottom-bar');
        if (bottomBar) {
          bottomBar.classList.toggle('mode-search', !isAdd);
          bottomBar.classList.toggle('mode-add', isAdd);
        }

        const revealBtn = this.querySelector('#btn-reveal-summary');
        if (revealBtn) {
          revealBtn.classList.toggle('mode-search', !isAdd);
          revealBtn.classList.toggle('mode-add', isAdd);
          revealBtn.innerHTML = isAdd ? '💰 입력 금액 보기 ▲' : '💰 지출 합계 보기 ▲';
        }

        // Trigger Mode Toast on desktop only (mobile uses bottom sheet transitions)
        if (typeof window === 'undefined' || window.innerWidth > 768) {
          this.querySelector('#mode-toast')?.show(mode);
        }

        this.updateMobileToggleBar();
        this.updateSummaryBar();
      })
    );

    // Summary bar visibility state
    this._unsubs.push(
      store.subscribe('isSummaryHidden', (isHidden) => {
        this.updateSummaryBarVisibility(isHidden);
      })
    );

    // Mobile form drawer open/closed state
    this._unsubs.push(
      store.subscribe('isMobileFormOpen', (isOpen) => {
        const controls = this.querySelector('.controls-section');
        if (controls) {
          controls.classList.toggle('mobile-expanded', Boolean(isOpen));
        }
        this.updateMobileToggleBar();
      })
    );

    // Mobile bottom sheet & dock state
    this._unsubs.push(
      store.subscribe('mobileActiveSheet', (sheet) => {
        this.updateMobileDock(sheet);
        if (sheet === 'add' || sheet === 'search') {
          const bodySel = sheet === 'add' ? '#add-section .mobile-sheet-body' : '#search-section .mobile-sheet-body';
          const sheetBody = this.querySelector(bodySel);
          if (sheetBody) sheetBody.scrollTop = 0;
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
        this.syncMobileOverlayLock();
      })
    );

    this._unsubs.push(
      store.subscribe('isAiModalOpen', () => {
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
    this._unsubs.push(store.subscribe('currentPriceInput', onSummaryChange));
    this._unsubs.push(store.subscribe('items', onSummaryChange));
    this._unsubs.push(store.subscribe('pagination', onSummaryChange));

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

    // Theme active updates
    this._unsubs.push(
      store.subscribe('activeTheme', (theme) => {
        const isDark = theme === 'dark';
        const title = isDark ? '라이트 모드 [Alt+L]' : '다크 모드 [Alt+L]';

        const switches = this.querySelectorAll('.theme-pill-switch');
        switches.forEach(sw => {
          sw.classList.toggle('is-dark', isDark);
          sw.setAttribute('aria-checked', String(isDark));
          sw.title = title;
        });
      })
    );
  }

  bindEvents() {
    // Theme Toggle triggers
    const toggleTheme = (e) => {
      if (e) e.stopPropagation();
      this.handleThemeToggle();
    };
    this.querySelector('#theme-toggle-switch-desktop')?.addEventListener('click', toggleTheme);
    this.querySelector('#theme-toggle-switch-mobile')?.addEventListener('click', toggleTheme);

    // Mode toggling via Header Tabs (desktop & mobile)
    this.querySelectorAll('.btn-mode-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetMode = btn.dataset.mode;
        const { mode, isMobileFormOpen } = store.getState();
        if (targetMode === mode) {
          // If already on this mode, toggle open/collapse
          store.setMobileFormOpen(!isMobileFormOpen);
        } else {
          // Switch mode and expand drawer
          store.setMode(targetMode);
          store.setMobileFormOpen(true);
        }
      });
    });

    // Mobile Input Toggle Bar
    this.querySelector('#btn-toggle-mobile-form')?.addEventListener('click', () => {
      store.toggleMobileForm();
    });

    // Options Modal triggers
    this.querySelector('#btn-open-options-desktop').addEventListener('click', (e) => {
      e.stopPropagation();
      store.openOptionsModal();
    });
    this.querySelector('#btn-open-options-mobile').addEventListener('click', () => {
      store.openOptionsModal();
    });

    // Stats Toggle triggers
    const toggleStats = (e) => {
      if (e) e.stopPropagation();
      store.toggleStats();
    };
    this.querySelector('#btn-toggle-stats-desktop').addEventListener('click', toggleStats);
    this.querySelector('#btn-toggle-stats-mobile')?.addEventListener('click', () => {
      const { mobileActiveSheet } = store.getState();
      if (mobileActiveSheet === 'stats') {
        store.closeMobileSheets();
      } else {
        store.openMobileSheet('stats');
      }
    });

    // Mobile Bottom Navigation Dock
    this.querySelector('#dock-btn-list')?.addEventListener('click', () => {
      const { mobileActiveSheet } = store.getState();
      if (mobileActiveSheet !== 'none') {
        store.closeMobileSheets();
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });

    this.querySelector('#dock-btn-filter')?.addEventListener('click', () => {
      const { mobileActiveSheet } = store.getState();
      if (mobileActiveSheet === 'search') {
        store.closeMobileSheets();
      } else {
        store.openMobileSheet('search');
      }
    });

    this.querySelector('#dock-btn-add')?.addEventListener('click', () => {
      const { mobileActiveSheet } = store.getState();
      if (mobileActiveSheet === 'add') {
        store.closeMobileSheets();
      } else {
        store.openMobileSheet('add');
      }
    });

    // Mobile Sheet Backdrop dismiss
    this.querySelector('#mobile-sheet-backdrop')?.addEventListener('click', () => {
      store.closeMobileSheets();
    });

    // Mobile Always-Visible Context Strip Controls
    this.querySelector('#mobile-prev-month')?.addEventListener('click', () => {
      this.querySelector('#expense-search')?.navigateMonth(-1);
      this.updateMobileContextStrip();
    });
    this.querySelector('#mobile-next-month')?.addEventListener('click', () => {
      this.querySelector('#expense-search')?.navigateMonth(1);
      this.updateMobileContextStrip();
    });
    this.querySelectorAll('.btn-mobile-period-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const period = btn.dataset.period;
        if (period) {
          this.querySelector('#expense-search')?.applyPeriod(period);
          this.updateMobileContextStrip();
        }
      });
    });
    this.querySelector('#btn-mobile-sort')?.addEventListener('click', () => {
      this.cycleMobileSort();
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

    // Reset mobile sheet state when resizing back to desktop
    if (typeof window !== 'undefined' && window.matchMedia) {
      this._mobileMql = window.matchMedia('(max-width: 768px)');
      this._onViewportChange = (e) => {
        if (!e.matches && store.getState().mobileActiveSheet !== 'none') {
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
    this.addEventListener('price-input-changed', () => this.updateSummaryBar());
    this.addEventListener('open-ai-modal', () => {
      store.openAiModal();
    });
    this.addEventListener('open-ai-settings', () => {
      store.closeAiModal();
      store.openOptionsModal();
      this.querySelector('#expense-options')?.switchTab('ai');
    });
    this.addEventListener('ai-analysis-completed', (e) => {
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        store.openMobileSheet('add');
      } else if (store.getState().mode !== 'add') {
        store.setMode('add');
      }
      this.querySelector('#expense-add')?.applyAiResult(e.detail);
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
        // Automatically switch filter to 'all' so all newly migrated records are immediately displayed
        searchEl.applyPeriod('all');
      } else {
        await this.reloadItems({});
      }
    });

    this.addEventListener('reset-filters', () => {
      this.querySelector('#expense-search')?.applyPeriod('all');
    });

    this.addEventListener('search-state-changed', () => {
      this.updateMobileContextStrip();
    });

    // Progressive pagination events
    this.addEventListener('load-more-items', () => this.handleLoadMore());
    this.addEventListener('load-all-items', () => this.handleLoadAll());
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
        if (typeof window !== 'undefined' && window.innerWidth <= 768) {
          store.closeMobileSheets();
        } else if (store.getState().mode !== 'search') {
          store.setMode('search');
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
      if (store.getState().isAiModalOpen) return;
      if (e.dataTransfer && e.dataTransfer.types && Array.from(e.dataTransfer.types).includes('Files')) {
        dragCounter++;
        if (dropOverlay) dropOverlay.style.display = 'flex';
      }
    };

    this._onDragOver = (e) => {
      if (store.getState().isAiModalOpen) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    this._onDragLeave = (e) => {
      if (store.getState().isAiModalOpen) return;
      dragCounter--;
      if (dragCounter <= 0) {
        dragCounter = 0;
        if (dropOverlay) dropOverlay.style.display = 'none';
      }
    };

    this._onDrop = (e) => {
      if (store.getState().isAiModalOpen) return;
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
    const { mode, editItem, isOptionsOpen, isAiModalOpen } = store.getState();

    if (e.key === 'Escape' && isAiModalOpen) {
      store.closeAiModal();
      return;
    }
    if (isAiModalOpen) {
      return;
    }

    // 1. Shift + Enter -> Mode toggle (Add <-> Search)
    if (e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      store.toggleMode();
      return;
    }

    // 2. Ctrl/Cmd + Enter -> Submit Item (in Add mode) OR Search (in Search mode)
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      if (mode === 'add') {
        this.querySelector('#expense-add')?.submitItem();
      } else {
        this.querySelector('#expense-search')?.triggerSearch();
      }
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

    // 11. Escape -> Close Modals, Collapse Mobile Drawer/Sheet, or Reset search filters
    if (e.key === 'Escape') {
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

  updateMobileToggleBar() {
    const bar = this.querySelector('#btn-toggle-mobile-form');
    const icon = this.querySelector('#mobile-toggle-icon');
    const label = this.querySelector('#mobile-toggle-label');
    const chevron = this.querySelector('#mobile-toggle-chevron');
    if (!bar || !icon || !label || !chevron) return;

    const { mode, isMobileFormOpen } = store.getState();
    const isAdd = mode === 'add';

    bar.classList.toggle('mode-add', isAdd);
    bar.classList.toggle('mode-search', !isAdd);
    bar.classList.toggle('is-open', Boolean(isMobileFormOpen));

    this.querySelectorAll('.btn-mode-tab').forEach(btn => {
      const matches = btn.dataset.mode === mode;
      btn.classList.toggle('active', matches);
      btn.classList.toggle('drawer-open', matches && Boolean(isMobileFormOpen));
    });

    if (isMobileFormOpen) {
      icon.textContent = '▲';
      label.textContent = isAdd ? '지출 입력창 접기 (Hide)' : '검색 필터 접기 (Hide)';
      chevron.textContent = '▲';
    } else {
      if (isAdd) {
        icon.textContent = '➕';
        label.textContent = '새 지출 입력창 열기 (Add Expense)';
        chevron.textContent = '▼';
      } else {
        icon.textContent = '🔍';
        label.textContent = '검색 필터 열기 (Search & Filter)';
        chevron.textContent = '▼';
      }
    }
  }

  syncMobileOverlayLock() {
    if (typeof document === 'undefined') return;
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;
    const state = store.getState();
    const hasOverlay = isMobile && (
      state.mobileActiveSheet !== 'none' ||
      Boolean(state.editItem) ||
      Boolean(state.isOptionsOpen) ||
      Boolean(state.isAiModalOpen)
    );
    document.documentElement.classList.toggle('mobile-overlay-open', hasOverlay);
    document.body.classList.toggle('mobile-overlay-open', hasOverlay);
  }

  updateMobileDock(sheet) {
    const activeSheet = sheet || store.getState().mobileActiveSheet || 'none';
    const backdrop = this.querySelector('#mobile-sheet-backdrop');
    if (backdrop) {
      backdrop.classList.toggle('active', activeSheet !== 'none');
    }

    this.querySelector('#dock-btn-list')?.classList.toggle('active', activeSheet === 'none');
    this.querySelector('#dock-btn-filter')?.classList.toggle('active', activeSheet === 'search');
    this.querySelector('#dock-btn-add')?.classList.toggle('active', activeSheet === 'add');
    this.querySelector('#btn-toggle-stats-mobile')?.classList.toggle('active', activeSheet === 'stats');
  }

  updateMobileContextStrip() {
    const searchEl = this.querySelector('#expense-search');
    const monthLabel = this.querySelector('#mobile-month-label');
    const chipsBar = this.querySelector('#mobile-active-chips-bar');
    const filterBadge = this.querySelector('#dock-filter-badge');

    if (searchEl && monthLabel) {
      monthLabel.textContent = searchEl.activePeriod === 'all'
        ? '전체 기간'
        : `${searchEl.currentYear}년 ${searchEl.currentMonth}월`;
    }

    if (searchEl) {
      this.querySelectorAll('.btn-mobile-period-pill').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.period === searchEl.activePeriod);
      });
    }

    if (searchEl && chipsBar) {
      const chips = typeof searchEl.getActiveChips === 'function' ? searchEl.getActiveChips() : [];
      const customDateActive = searchEl.activePeriod === 'custom' && searchEl.querySelector('#search-date')?.value.trim();
      const badgeCount = chips.length + (customDateActive ? 1 : 0);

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
      label.textContent = s.order === 'asc' ? '↑ 금액 낮은순' : '↓ 금액 높은순';
    } else if (s.field === 'date') {
      label.textContent = s.order === 'asc' ? '↑ 오래된순' : '↓ 최신순';
    } else {
      label.textContent = '↕ 최신순';
    }
  }

  cycleMobileSort() {
    const cur = store.getState().sort || { field: null, order: 'desc' };
    let next = { field: 'date', order: 'asc' };
    if (!cur.field || (cur.field === 'date' && cur.order === 'desc')) {
      next = { field: 'date', order: 'asc' };
    } else if (cur.field === 'date' && cur.order === 'asc') {
      next = { field: 'price', order: 'desc' };
    } else if (cur.field === 'price' && cur.order === 'desc') {
      next = { field: 'price', order: 'asc' };
    } else {
      next = { field: 'date', order: 'desc' };
    }
    this.handleSortChanged(next);
  }

  updateSummaryBar() {
    const label = this.querySelector('#summary-label');
    const amount = this.querySelector('#summary-amount');
    const mobileCount = this.querySelector('#mobile-summary-count');
    const mobileAmount = this.querySelector('#mobile-summary-amount');

    const { mode, currentPriceInput, items, pagination } = store.getState();
    const total = pagination?.totalItems || items.length;

    if (mobileCount && mobileAmount) {
      mobileCount.textContent = total > items.length && items.length > 0
        ? `${items.length.toLocaleString()}/${total.toLocaleString()}건`
        : `${total.toLocaleString()}건`;
      mobileAmount.innerHTML = formatCurrencyTotalsHtml(items);
    }

    if (!label || !amount) return;

    if (mode === 'add') {
      label.textContent = '입력 금액 (Current):';
      const addCurrency = this.querySelector('#expense-add')?.querySelector('#add-currency')?.value ||
                          this.querySelector('#expense-add')?.querySelector('#add-country')?.value;
      amount.textContent = formatCurrency(currentPriceInput, addCurrency);
    } else {
      if (total > items.length && items.length > 0) {
        label.innerHTML = `지출 합계 <span class="summary-page-note">(${items.length.toLocaleString()} / ${total.toLocaleString()}건)</span>:`;
        amount.innerHTML = formatCurrencyTotalsHtml(items);
      } else {
        label.textContent = total > 0 ? `지출 합계 (${total.toLocaleString()}건):` : '지출 합계 (Total):';
        amount.innerHTML = formatCurrencyTotalsHtml(items);
      }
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
    const dotMobile = this.querySelector('#realtime-dot-mobile');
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

    [dotMobile, dotDesktop, dotDesktopHeader].forEach(dot => {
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
    this._lastLocalOptionReloadAt = Date.now();
    try {
      const options = await api.getOptions();
      store.setOptions(options);
      this._lastLocalOptionReloadAt = Date.now();
    } catch (err) {
      console.error('Failed to reload options:', err);
    }
  }

  async reloadItems(filters) {
    if (this._loadAbortController) {
      this._loadAbortController.abort();
    }
    const controller = new AbortController();
    this._loadAbortController = controller;
    this._lastLocalItemReloadAt = Date.now();

    try {
      store.setLoading(true, { loaded: 0, total: 0, percent: 0, message: '데이터를 불러오는 중입니다...' });
      const activeFilters = filters || store.getState().filters;
      const result = await api.getItemsPage(activeFilters, 1, 1000, this._currentSort, controller.signal);

      // Apply results if request was not aborted
      if (!controller.signal.aborted) {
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
      store.setLoading(false);
    } finally {
      if (this._loadAbortController === controller) {
        this._loadAbortController = null;
      }
    }
  }

  async silentReloadItems() {
    try {
      const activeFilters = store.getState().filters;
      const result = await api.getItemsPage(activeFilters, 1, 1000, this._currentSort);
      store.setItems(result.items);
      store.setPagination({
        page: result.page,
        perPage: result.perPage,
        totalItems: result.totalItems,
        totalPages: result.totalPages,
        hasMore: result.page < result.totalPages,
        isLoadingMore: false
      });
    } catch (err) {
      console.warn('[Realtime Sync] Silent background refresh error:', err);
    }
  }

  async handleLoadMore() {
    const { pagination, filters } = store.getState();
    if (!pagination.hasMore || pagination.isLoadingMore || this._loadAbortController) return;

    const nextPage = pagination.page + 1;
    store.setPagination({ isLoadingMore: true });

    try {
      const activeFilters = filters || {};
      const result = await api.getItemsPage(activeFilters, nextPage, pagination.perPage, this._currentSort);

      store.appendItems(result.items, {
        page: result.page,
        perPage: result.perPage,
        totalItems: result.totalItems,
        totalPages: result.totalPages,
        hasMore: result.page < result.totalPages,
        isLoadingMore: false
      });
    } catch (err) {
      console.error('Failed to load more items:', err);
      store.setPagination({ isLoadingMore: false });
    }
  }

  async handleLoadAll() {
    const { pagination, filters } = store.getState();
    if (!pagination.hasMore || pagination.isLoadingMore) return;

    const activeFilters = filters || {};
    const total = pagination.totalItems;

    store.setLoading(true, {
      loaded: store.getState().items.length,
      total,
      percent: Math.min(100, Math.round((store.getState().items.length / total) * 100)),
      message: '전체 데이터 불러오는 중...'
    });

    try {
      while (store.getState().pagination?.hasMore) {
        const { pagination: p } = store.getState();
        const nextPage = p.page + 1;
        const result = await api.getItemsPage(activeFilters, nextPage, p.perPage, this._currentSort);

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
      store.setLoading(false);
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
    try {
      await api.addItem(itemData);
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        store.closeMobileSheets();
        this.querySelector('#mode-toast')?.showMessage('✓ 추가 완료');
      }
      await this.reloadItems();
    } catch (err) {
      alert(`항목 추가 실패: ${err.message}`);
    }
  }

  async handleAddInstallment(installmentData) {
    try {
      const res = await api.addInstallment(installmentData);
      if (typeof window !== 'undefined' && window.innerWidth <= 768) {
        store.closeMobileSheets();
      }
      await this.reloadItems();
      this.querySelector('#mode-toast')?.showMessage(`💳 할부 ${res.months}건 등록 완료`);
    } catch (err) {
      alert(`할부 등록 실패: ${err.message}`);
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
