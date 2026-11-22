import { getCurrentMonthRange } from './api.js';

/**
 * Lightweight, zero-dependency reactive store for ExpenseTracker
 * Enables autonomous, composable Web Components with unidirectional data flow
 */
class ExpenseStore {
  constructor() {
    const savedSummaryHidden = typeof localStorage !== 'undefined' ? localStorage.getItem('expense_summary_hidden') === 'true' : false;
    const { themePreference: savedThemePreference, layoutMode: savedLayoutMode } = this.loadUserSettings();
    const prefersDark = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : true;
    const initialActiveTheme = savedThemePreference === 'light' ? 'light' : (savedThemePreference === 'system' ? (prefersDark ? 'dark' : 'light') : 'dark');

    this.state = {
      items: [],
      options: [],
      groupedOptions: { countries: [], currencies: [], kinds: [], methods: [], owners: [] },
      filters: {
        date: getCurrentMonthRange()
      },
      chartSelectedKinds: null,
      isOnline: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
      realtimeStatus: 'connecting', // 'connected' | 'connecting' | 'disconnected'
      isStatsOpen: false,
      editItem: null,
      isOptionsOpen: false,
      isAddModalOpen: false,
      isMobileFormOpen: false,
      mobileActiveSheet: 'none', // 'none' | 'search' | 'stats'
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
      activeTheme: initialActiveTheme,       // 'light' | 'dark'
      layoutMode: savedLayoutMode            // 'unified' | 'desktop'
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
      this.applyLayoutMode(savedLayoutMode);
    }
  }

  loadUserSettings() {
    let parsed = null;
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem('expense_user_settings');
        if (raw) {
          parsed = JSON.parse(raw);
        }
      } catch (_) {
        parsed = null;
      }
    }
    const rawTheme = parsed?.themePreference || (typeof localStorage !== 'undefined' ? localStorage.getItem('expense_theme') : null) || 'dark';
    const rawLayout = parsed?.layoutMode || (typeof localStorage !== 'undefined' ? localStorage.getItem('expense_layout_mode') : null) || 'unified';
    return {
      themePreference: ['light', 'dark', 'system'].includes(rawTheme) ? rawTheme : 'dark',
      layoutMode: ['unified', 'desktop'].includes(rawLayout) ? rawLayout : 'unified'
    };
  }

  saveUserSettings({ themePreference, layoutMode } = {}) {
    const resolvedTheme = ['light', 'dark', 'system'].includes(themePreference)
      ? themePreference
      : (this.state?.themePreference || 'dark');
    const resolvedLayout = ['unified', 'desktop'].includes(layoutMode)
      ? layoutMode
      : (this.state?.layoutMode || 'unified');

    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem('expense_theme', resolvedTheme);
        localStorage.setItem('expense_layout_mode', resolvedLayout);
        localStorage.setItem('expense_user_settings', JSON.stringify({
          themePreference: resolvedTheme,
          layoutMode: resolvedLayout
        }));
      } catch (_) {}
    }

    return { themePreference: resolvedTheme, layoutMode: resolvedLayout };
  }

  isUnifiedLayout() {
    if (this.state.layoutMode !== 'desktop') return true;
    return typeof window !== 'undefined' && window.innerWidth <= 768;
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
    if (partialState && partialState.isStatsOpen === false && this.state.chartSelectedKinds !== null) {
      partialState = { ...partialState, chartSelectedKinds: null };
    }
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

  setFilters(filters) {
    this.setState({ filters: filters || {} });
  }

  setChartSelectedKinds(kinds) {
    if (!Array.isArray(kinds)) {
      if (this.state.chartSelectedKinds !== null) {
        this.setState({ chartSelectedKinds: null });
      }
      return;
    }
    const next = kinds.map((k) => String(k || '').trim() || '미지정');
    const prev = this.state.chartSelectedKinds;
    if (
      Array.isArray(prev) &&
      prev.length === next.length &&
      prev.every((val, idx) => val === next[idx])
    ) {
      return;
    }
    this.setState({ chartSelectedKinds: next });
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
    if (this.isUnifiedLayout()) {
      this.setState({
        isStatsOpen: open,
        isAddModalOpen: open ? false : this.state.isAddModalOpen,
        isOptionsOpen: open ? false : this.state.isOptionsOpen,
        isMobileFormOpen: open ? false : this.state.isMobileFormOpen,
        mobileActiveSheet: open ? 'stats' : (this.state.isMobileFormOpen ? 'search' : 'none')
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
    if (this.isUnifiedLayout()) {
      this.setState({
        isOptionsOpen: true,
        isMobileFormOpen: false,
        isStatsOpen: false,
        isAddModalOpen: false,
        mobileActiveSheet: 'none'
      });
    } else {
      this.setState({ isOptionsOpen: true });
    }
  }

  closeOptionsModal() {
    this.setState({ isOptionsOpen: false });
  }

  openAddModal() {
    if (this.isUnifiedLayout()) {
      this.setState({
        isAddModalOpen: true,
        isMobileFormOpen: false,
        isStatsOpen: false,
        isOptionsOpen: false,
        mobileActiveSheet: 'none'
      });
    } else {
      this.setState({ isAddModalOpen: true });
    }
  }

  closeAddModal() {
    this.setState({ isAddModalOpen: false });
  }

  toggleAddModal() {
    if (this.state.isAddModalOpen) {
      this.closeAddModal();
    } else {
      this.openAddModal();
    }
  }

  setMobileFormOpen(isOpen) {
    const open = Boolean(isOpen);
    const nextSheet = open ? 'search' : (this.state.isStatsOpen ? 'stats' : 'none');
    const partial = {
      isMobileFormOpen: open,
      mobileActiveSheet: nextSheet
    };
    if (open && this.isUnifiedLayout()) {
      partial.isStatsOpen = false;
      partial.isAddModalOpen = false;
      partial.isOptionsOpen = false;
    }
    this.setState(partial);
  }

  toggleMobileForm() {
    this.setMobileFormOpen(!this.state.isMobileFormOpen);
  }

  openMobileSheet(sheet) {
    if (sheet === 'search') {
      this.setState({
        isMobileFormOpen: true,
        isStatsOpen: false,
        isAddModalOpen: false,
        mobileActiveSheet: 'search'
      });
    } else if (sheet === 'stats') {
      this.setState({
        isStatsOpen: true,
        isMobileFormOpen: false,
        isAddModalOpen: false,
        mobileActiveSheet: 'stats'
      });
    } else {
      this.closeMobileSheets();
    }
  }

  closeMobileSheets() {
    this.setState({
      isMobileFormOpen: false,
      isStatsOpen: false,
      mobileActiveSheet: 'none'
    });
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
    this.saveUserSettings({ themePreference: pref });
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

  setLayoutMode(mode) {
    const resolved = mode === 'desktop' ? 'desktop' : 'unified';
    this.saveUserSettings({ layoutMode: resolved });
    this.applyLayoutMode(resolved);
    return resolved;
  }

  toggleLayoutMode() {
    const next = this.state.layoutMode === 'desktop' ? 'unified' : 'desktop';
    return this.setLayoutMode(next);
  }

  applyLayoutMode(mode) {
    const resolved = mode === 'desktop' ? 'desktop' : 'unified';
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-layout', resolved);
    }
    const partial = { layoutMode: resolved };
    if (resolved === 'desktop' && (typeof window === 'undefined' || window.innerWidth > 768)) {
      partial.isMobileFormOpen = false;
      partial.mobileActiveSheet = 'none';
    }
    this.setState(partial);
  }
}

export const store = new ExpenseStore();
