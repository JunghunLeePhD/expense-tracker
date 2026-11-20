import { getCurrentMonthRange } from './api.js';

/**
 * Lightweight, zero-dependency reactive store for ExpenseTracker
 * Enables autonomous, composable Web Components with unidirectional data flow
 */
class ExpenseStore {
  constructor() {
    const savedBudget = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('expense_monthly_budget')) || 0 : 0;
    const savedSummaryHidden = typeof localStorage !== 'undefined' ? localStorage.getItem('expense_summary_hidden') === 'true' : false;
    const savedThemePreference = typeof localStorage !== 'undefined' ? localStorage.getItem('expense_theme') || 'dark' : 'dark';
    const prefersDark = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : true;
    const initialActiveTheme = savedThemePreference === 'light' ? 'light' : (savedThemePreference === 'system' ? (prefersDark ? 'dark' : 'light') : 'dark');

    this.state = {
      items: [],
      options: [],
      groupedOptions: { countries: [], currencies: [], kinds: [], methods: [], owners: [] },
      filters: {
        date: getCurrentMonthRange()
      },
      mode: 'search', // 'search' | 'add'
      monthlyBudget: savedBudget,
      currentPriceInput: 0,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
      realtimeStatus: 'connecting', // 'connected' | 'connecting' | 'disconnected'
      isStatsOpen: false,
      editItem: null,
      isOptionsOpen: false,
      isAiModalOpen: false,
      isMobileFormOpen: false,
      mobileActiveSheet: 'none', // 'none' | 'add' | 'search' | 'stats'
      sort: { field: null, order: 'desc' },
      isSummaryHidden: savedSummaryHidden,
      isLoading: false,
      loadingProgress: { loaded: 0, total: 0, percent: 0, message: '' },
      pagination: {
        page: 1,
        perPage: 1000,
        totalItems: 0,
        totalPages: 1,
        hasMore: false,
        isLoadingMore: false
      },
      themePreference: savedThemePreference, // 'system' | 'light' | 'dark'
      activeTheme: initialActiveTheme        // 'light' | 'dark'
    };
    this.listeners = new Map();

    if (typeof window !== 'undefined' && window.matchMedia) {
      try {
        const mql = window.matchMedia('(prefers-color-scheme: dark)');
        const handler = (e) => {
          if (this.state.themePreference === 'system') {
            const effective = e.matches ? 'dark' : 'light';
            this.applyTheme('system', effective);
          }
        };
        if (mql.addEventListener) {
          mql.addEventListener('change', handler);
        } else if (mql.addListener) {
          mql.addListener(handler);
        }
      } catch (err) {
        console.warn('[ExpenseStore] Theme media query setup error:', err);
      }
    }

    if (typeof document !== 'undefined') {
      this.applyTheme(savedThemePreference, initialActiveTheme);
    }
  }

  getState() {
    return this.state;
  }

  subscribe(key, callback) {
    if (!this.listeners.has(key)) {
      this.listeners.set(key, new Set());
    }
    this.listeners.get(key).add(callback);

    // Immediately trigger with current state value
    try {
      callback(this.state[key], this.state);
    } catch (err) {
      console.error(`[ExpenseStore] Error in subscriber for '${key}':`, err);
    }

    // Return cleanup function
    return () => {
      this.listeners.get(key)?.delete(callback);
    };
  }

  setState(partialState) {
    const changes = {};
    let hasChanges = false;

    for (const [key, value] of Object.entries(partialState)) {
      if (this.state[key] !== value) {
        this.state[key] = value;
        changes[key] = value;
        hasChanges = true;
      }
    }

    if (!hasChanges) return;

    // Notify key-specific subscribers
    for (const [key, val] of Object.entries(changes)) {
      if (this.listeners.has(key)) {
        for (const cb of this.listeners.get(key)) {
          try {
            cb(val, this.state);
          } catch (err) {
            console.error(`[ExpenseStore] Error notifying subscriber for '${key}':`, err);
          }
        }
      }
    }

    // Notify wildcard subscribers
    if (this.listeners.has('*')) {
      for (const cb of this.listeners.get('*')) {
        try {
          cb(this.state, changes);
        } catch (err) {
          console.error('[ExpenseStore] Error notifying wildcard subscriber:', err);
        }
      }
    }
  }

  setItems(items) {
    this.setState({ items: Array.isArray(items) ? items : [] });
  }

  setOptions(options) {
    const list = Array.isArray(options) ? options : [];
    const currencies = list.filter(o => o.category?.toLowerCase() === 'currency' || o.category?.toLowerCase() === 'country').map(o => o.option);
    const grouped = {
      currencies,
      countries: currencies, // alias for backwards compatibility
      kinds: list.filter(o => o.category?.toLowerCase() === 'kind').map(o => o.option),
      methods: list.filter(o => o.category?.toLowerCase() === 'method').map(o => o.option),
      owners: list.filter(o => o.category?.toLowerCase() === 'owner').map(o => o.option)
    };
    this.setState({ options: list, groupedOptions: grouped });
  }

  setMode(mode) {
    this.setState({ mode: mode === 'add' ? 'add' : 'search' });
  }

  toggleMode() {
    this.setMode(this.state.mode === 'search' ? 'add' : 'search');
  }

  setBudget(amount) {
    const num = Number(amount) || 0;
    if (typeof localStorage !== 'undefined') {
      if (num > 0) {
        localStorage.setItem('expense_monthly_budget', String(num));
      } else {
        localStorage.removeItem('expense_monthly_budget');
      }
    }
    this.setState({ monthlyBudget: num });
  }

  setFilters(filters) {
    this.setState({ filters: filters || {} });
  }

  setCurrentPriceInput(price) {
    this.setState({ currentPriceInput: Number(price) || 0 });
  }

  setIsOnline(isOnline) {
    this.setState({ isOnline: Boolean(isOnline) });
  }

  setRealtimeStatus(status) {
    this.setState({ realtimeStatus: status || 'disconnected' });
  }

  toggleStats() {
    this.setStatsOpen(!this.state.isStatsOpen);
  }

  setStatsOpen(isOpen) {
    const open = Boolean(isOpen);
    const isMobile = typeof window !== 'undefined' && window.innerWidth <= 768;
    if (isMobile) {
      this.setState({
        isStatsOpen: open,
        isMobileFormOpen: open ? false : this.state.isMobileFormOpen,
        mobileActiveSheet: open ? 'stats' : (this.state.isMobileFormOpen ? (this.state.mode === 'add' ? 'add' : 'search') : 'none')
      });
    } else {
      this.setState({ isStatsOpen: open });
    }
  }

  openEditModal(item) {
    this.setState({ editItem: item });
  }

  closeEditModal() {
    this.setState({ editItem: null });
  }

  openOptionsModal() {
    this.setState({ isOptionsOpen: true });
  }

  closeOptionsModal() {
    this.setState({ isOptionsOpen: false });
  }

  openAiModal() {
    this.setState({ isAiModalOpen: true });
  }

  closeAiModal() {
    this.setState({ isAiModalOpen: false });
  }

  setMobileFormOpen(isOpen) {
    const open = Boolean(isOpen);
    const nextSheet = open ? (this.state.mode === 'add' ? 'add' : 'search') : (this.state.isStatsOpen ? 'stats' : 'none');
    const partial = {
      isMobileFormOpen: open,
      mobileActiveSheet: nextSheet
    };
    if (open && typeof window !== 'undefined' && window.innerWidth <= 768) {
      partial.isStatsOpen = false;
    }
    this.setState(partial);
  }

  toggleMobileForm() {
    this.setMobileFormOpen(!this.state.isMobileFormOpen);
  }

  openMobileSheet(sheet) {
    if (sheet === 'add') {
      this.setState({
        mode: 'add',
        isMobileFormOpen: true,
        isStatsOpen: false,
        mobileActiveSheet: 'add'
      });
    } else if (sheet === 'search') {
      this.setState({
        mode: 'search',
        isMobileFormOpen: true,
        isStatsOpen: false,
        mobileActiveSheet: 'search'
      });
    } else if (sheet === 'stats') {
      this.setState({
        isStatsOpen: true,
        isMobileFormOpen: false,
        mobileActiveSheet: 'stats'
      });
    } else {
      this.closeMobileSheets();
    }
  }

  closeMobileSheets() {
    const partial = {
      isMobileFormOpen: false,
      isStatsOpen: false,
      mobileActiveSheet: 'none'
    };
    if (this.state.mode === 'add') {
      partial.mode = 'search';
    }
    this.setState(partial);
  }

  setSort(field, order = 'desc') {
    this.setState({
      sort: {
        field: field || null,
        order: order === 'asc' ? 'asc' : 'desc'
      }
    });
  }

  toggleSummaryHidden() {
    this.setSummaryHidden(!this.state.isSummaryHidden);
  }

  setSummaryHidden(isHidden) {
    const val = Boolean(isHidden);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('expense_summary_hidden', String(val));
    }
    this.setState({ isSummaryHidden: val });
  }

  setLoading(isLoading, progress = {}) {
    const current = this.state.loadingProgress || { loaded: 0, total: 0, percent: 0, message: '' };
    this.setState({
      isLoading: Boolean(isLoading),
      loadingProgress: {
        loaded: progress.loaded !== undefined ? progress.loaded : (isLoading ? current.loaded : 0),
        total: progress.total !== undefined ? progress.total : (isLoading ? current.total : 0),
        percent: progress.percent !== undefined ? progress.percent : (isLoading ? current.percent : (isLoading ? 0 : 100)),
        message: progress.message !== undefined ? progress.message : (isLoading ? current.message : '')
      }
    });
  }

  setLoadingProgress({ loaded = 0, total = 0, percent = 0, message = '' }) {
    this.setState({
      isLoading: true,
      loadingProgress: { loaded, total, percent, message }
    });
  }

  setPagination(pagination) {
    const current = this.state.pagination || {};
    this.setState({
      pagination: {
        ...current,
        ...pagination
      }
    });
  }

  appendItems(newItems, pagination = {}) {
    const itemsToAdd = Array.isArray(newItems) ? newItems : [];
    const currentItems = Array.isArray(this.state.items) ? this.state.items : [];
    const updatedItems = [...currentItems, ...itemsToAdd];

    const currentPagination = this.state.pagination || {};
    const updatedPagination = {
      ...currentPagination,
      ...pagination
    };

    this.setState({
      items: updatedItems,
      pagination: updatedPagination
    });
  }

  setTheme(preference) {
    const pref = ['light', 'dark', 'system'].includes(preference) ? preference : 'dark';
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('expense_theme', pref);
    }
    const prefersDark = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : true;
    const effectiveTheme = pref === 'light' ? 'light' : (pref === 'system' ? (prefersDark ? 'dark' : 'light') : 'dark');
    this.applyTheme(pref, effectiveTheme);
    return effectiveTheme;
  }

  toggleTheme() {
    const next = this.state.activeTheme === 'dark' ? 'light' : 'dark';
    this.setTheme(next);
    return next;
  }

  applyTheme(preference, effectiveTheme) {
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', effectiveTheme);
      document.documentElement.setAttribute('data-theme-preference', preference);
      const metaTheme = document.querySelector('meta[name="theme-color"]');
      if (metaTheme) {
        metaTheme.setAttribute('content', effectiveTheme === 'dark' ? '#0f172a' : '#1e73e9');
      }
    }
    this.setState({ themePreference: preference, activeTheme: effectiveTheme });
  }
}

export const store = new ExpenseStore();
