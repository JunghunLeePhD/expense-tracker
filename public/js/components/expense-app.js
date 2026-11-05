import { api } from '../api.js';
import './mode-toast.js';
import './expense-modal.js';
import './expense-options.js';
import './expense-search.js';
import './expense-add.js';
import './expense-list.js';

/**
 * <expense-app>
 * Master application controller and layout orchestrator
 */
export class ExpenseApp extends HTMLElement {
  constructor() {
    super();
    this.mode = 'search'; // 'search' | 'add'
    this.items = [];
    this.options = [];
    this.groupedOptions = { countries: [], kinds: [], methods: [], owners: [] };
    this.currentPriceInput = 0;
  }

  async connectedCallback() {
    this.innerHTML = `
      <div class="app-layout">
        <!-- Centered Animated Alert Toast -->
        <mode-toast id="mode-toast"></mode-toast>

        <!-- Edit Item Modal -->
        <expense-modal id="expense-modal"></expense-modal>

        <!-- Category Options Modal -->
        <expense-options id="expense-options"></expense-options>

        <!-- Mobile Header Navigation (visible on iPad/iPhone) -->
        <header class="mobile-header">
          <div class="mobile-header-brand">
            <span class="brand-title">ExpenseTracker</span>
          </div>
          <div class="mobile-mode-switcher">
            <button type="button" class="btn-mode-tab active" data-mode="search">🔍 검색</button>
            <button type="button" class="btn-mode-tab" data-mode="add">➕ 추가</button>
          </div>
          <button type="button" class="btn-header-action" id="btn-open-options-mobile" title="옵션 설정">
            ⚙️
          </button>
        </header>

        <!-- Main Workspace Container -->
        <div class="workspace-container">
          <!-- Desktop Sidebar / Mode Switch Trigger (left side strip) -->
          <aside class="desktop-sidebar mode-search" id="mode-sidebar" title="클릭하여 모드 전환 (Shift+Enter)">
            <div class="sidebar-track">
              <span class="sidebar-label">검색 / 추가 전환</span>
            </div>
            <button type="button" class="sidebar-settings-btn" id="btn-open-options-desktop" title="옵션 설정">
              ⚙️
            </button>
          </aside>

          <!-- Main Content Area -->
          <main class="main-content">
            <!-- Search & Add Control Strip -->
            <section class="controls-section">
              <div class="mode-container mode-search" id="search-section">
                <expense-search id="expense-search"></expense-search>
              </div>
              <div class="mode-container mode-add hide" id="add-section">
                <expense-add id="expense-add"></expense-add>
              </div>
            </section>

            <!-- Items Table / Cards Section -->
            <section class="list-section">
              <expense-list id="expense-list"></expense-list>
            </section>

            <!-- Sticky Bottom Summary Bar -->
            <footer class="bottom-bar mode-search" id="bottom-bar">
              <div class="summary-display">
                <span class="summary-label" id="summary-label">합계 (Total):</span>
                <span class="summary-amount" id="summary-amount">0</span>
              </div>
            </footer>
          </main>
        </div>
      </div>
    `;

    this.bindEvents();
    await this.loadInitialData();

    // Connect Realtime SSE sync across devices
    this._unsubscribeRealtime = api.subscribeRealtime((event) => {
      if (event && event.record) {
        if (event.record.collectionName === 'options') {
          this.reloadOptions();
        } else {
          this.reloadItems();
        }
      }
    });
  }

  disconnectedCallback() {
    if (this._unsubscribeRealtime) {
      this._unsubscribeRealtime();
    }
    if (this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown);
    }
  }

  bindEvents() {
    // Mode toggling via Desktop Sidebar Click
    const sidebar = this.querySelector('#mode-sidebar');
    sidebar.addEventListener('click', (e) => {
      if (e.target.closest('#btn-open-options-desktop')) return;
      this.toggleMode();
    });

    // Mode toggling via Mobile Header Tabs
    this.querySelectorAll('.btn-mode-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetMode = btn.dataset.mode;
        if (targetMode && targetMode !== this.mode) {
          this.setMode(targetMode);
        }
      });
    });

    // Options Modal triggers
    this.querySelector('#btn-open-options-desktop').addEventListener('click', () => {
      this.querySelector('#expense-options').open();
    });
    this.querySelector('#btn-open-options-mobile').addEventListener('click', () => {
      this.querySelector('#expense-options').open();
    });

    // Custom Component Events
    this.addEventListener('search-items', (e) => this.handleSearch(e.detail));
    this.addEventListener('add-item', (e) => this.handleAddItem(e.detail));
    this.addEventListener('save-item', (e) => this.handleSaveItem(e.detail));
    this.addEventListener('delete-item', (e) => this.handleDeleteItem(e.detail.id));
    this.addEventListener('edit-item-request', (e) => {
      this.querySelector('#expense-modal').open(e.detail.item, this.groupedOptions);
    });

    this.addEventListener('add-option', (e) => this.handleAddOption(e.detail));
    this.addEventListener('delete-option', (e) => this.handleDeleteOption(e.detail.id));

    this.addEventListener('price-input-changed', (e) => {
      this.currentPriceInput = e.detail.currentPrice || 0;
      if (this.mode === 'add') {
        this.updateSummaryBar();
      }
    });

    // Global Keyboard Shortcuts (MacBook / Desktop)
    this._onKeyDown = (e) => this.handleGlobalKeyDown(e);
    window.addEventListener('keydown', this._onKeyDown);
  }

  disconnectedCallback() {
    if (this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown);
    }
  }

  handleGlobalKeyDown(e) {
    // Shift + Enter -> Mode toggle
    if (e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      this.toggleMode();
      return;
    }

    // Alt/Option + Enter -> Toggle Limit
    if (e.altKey && e.key === 'Enter') {
      e.preventDefault();
      const searchEl = this.querySelector('#expense-search');
      if (searchEl) searchEl.toggleLimit();
      return;
    }

    // Ctrl + Enter -> Search
    if (e.ctrlKey && !e.metaKey && e.key === 'Enter') {
      e.preventDefault();
      const searchEl = this.querySelector('#expense-search');
      if (searchEl) searchEl.triggerSearch();
      return;
    }

    // Cmd + Enter -> Add item
    if (e.metaKey && e.key === 'Enter') {
      if (this.mode === 'add') {
        e.preventDefault();
        const addEl = this.querySelector('#expense-add');
        if (addEl) addEl.submitItem();
      }
      return;
    }

    // Escape -> Reset search (if modal not open)
    if (e.key === 'Escape') {
      const modal = this.querySelector('#expense-modal');
      const optionsModal = this.querySelector('#expense-options');
      if (modal.classList.contains('open') || optionsModal.classList.contains('open')) {
        return; // Handled by modals
      }
      const searchEl = this.querySelector('#expense-search');
      if (searchEl) searchEl.resetFilters();
      return;
    }

    // Meta + Backspace -> Delete latest item
    if (e.metaKey && e.key === 'Backspace') {
      e.preventDefault();
      const listEl = this.querySelector('#expense-list');
      if (listEl) listEl.deleteLatest();
      return;
    }
  }

  toggleMode() {
    this.setMode(this.mode === 'search' ? 'add' : 'search');
  }

  setMode(newMode) {
    this.mode = newMode;
    const isAdd = this.mode === 'add';

    // Show/hide input sections
    const searchSec = this.querySelector('#search-section');
    const addSec = this.querySelector('#add-section');
    searchSec.classList.toggle('hide', isAdd);
    addSec.classList.toggle('hide', !isAdd);

    // Update Desktop sidebar styling
    const sidebar = this.querySelector('#mode-sidebar');
    sidebar.classList.toggle('mode-search', !isAdd);
    sidebar.classList.toggle('mode-add', isAdd);

    // Update Mobile header tabs
    this.querySelectorAll('.btn-mode-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.mode === this.mode);
    });

    // Update Bottom bar styling
    const bottomBar = this.querySelector('#bottom-bar');
    bottomBar.classList.toggle('mode-search', !isAdd);
    bottomBar.classList.toggle('mode-add', isAdd);

    // Trigger Mode Toast
    const toast = this.querySelector('#mode-toast');
    if (toast) toast.show(this.mode);

    // Update Summary
    this.updateSummaryBar();
  }

  updateSummaryBar() {
    const label = this.querySelector('#summary-label');
    const amount = this.querySelector('#summary-amount');
    if (!label || !amount) return;

    if (this.mode === 'add') {
      label.textContent = '입력 금액 (Current):';
      amount.textContent = Number(this.currentPriceInput).toLocaleString();
    } else {
      const total = this.items.reduce((acc, item) => acc + (Number(item.price) || 0), 0);
      label.textContent = '지출 합계 (Total):';
      amount.textContent = total.toLocaleString();
    }
  }

  async loadInitialData() {
    try {
      await this.reloadOptions();
      await this.reloadItems();
    } catch (err) {
      console.error('Failed to load initial data:', err);
    }
  }

  async reloadOptions() {
    this.options = await api.getOptions();
    this.groupedOptions = {
      countries: this.options.filter(o => o.category.toLowerCase() === 'country').map(o => o.option),
      kinds: this.options.filter(o => o.category.toLowerCase() === 'kind').map(o => o.option),
      methods: this.options.filter(o => o.category.toLowerCase() === 'method').map(o => o.option),
      owners: this.options.filter(o => o.category.toLowerCase() === 'owner').map(o => o.option)
    };

    const addEl = this.querySelector('#expense-add');
    if (addEl) addEl.setOptions(this.groupedOptions);

    const optEl = this.querySelector('#expense-options');
    if (optEl) optEl.setOptions(this.options);

    const modalEl = this.querySelector('#expense-modal');
    if (modalEl) modalEl.setOptions(this.groupedOptions);
  }

  async reloadItems(filters) {
    const searchEl = this.querySelector('#expense-search');
    const activeFilters = filters || (searchEl ? searchEl.getFilters() : {});
    const limit = activeFilters.limit || 'true';

    this.items = await api.getItems(activeFilters, limit);
    const listEl = this.querySelector('#expense-list');
    if (listEl) listEl.setItems(this.items);

    this.updateSummaryBar();
  }

  async handleSearch(filters) {
    await this.reloadItems(filters);
  }

  async handleAddItem(itemData) {
    try {
      await api.addItem(itemData);
      await this.reloadItems();
    } catch (err) {
      alert(`항목 추가 실패: ${err.message}`);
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

  async handleDeleteItem(id) {
    try {
      await api.deleteItem(id);
      await this.reloadItems();
    } catch (err) {
      alert(`항목 삭제 실패: ${err.message}`);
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
