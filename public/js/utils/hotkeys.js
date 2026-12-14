/**
 * Pure global keyboard shortcut resolver and dispatcher for <expense-app>.
 */

export function resolveGlobalHotkeyAction(
  e,
  {
    isInput = false,
    editItem = null,
    isOptionsOpen = false,
    isAddModalOpen = false,
    isMonthPickerOpen = false,
    mobileActiveSheet = 'none',
    isMobileFormOpen = false
  } = {}
) {
  if (!e || e.isComposing || e.keyCode === 229) return null;

  if (isAddModalOpen) {
    if (e.key === 'Escape') {
      return { type: 'close-add-modal', preventDefault: false };
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      return { type: 'submit-add-modal', preventDefault: true };
    }
    if (e.shiftKey && e.key === 'Enter' && e.target?.tagName !== 'TEXTAREA') {
      return { type: 'close-add-modal', preventDefault: true };
    }
    return null;
  }

  if (
    !editItem && !isOptionsOpen &&
    (((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) ||
      (!isInput && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === '/'))
  ) {
    return { type: 'toggle-search-sheet', preventDefault: true };
  }

  if (e.shiftKey && e.key === 'Enter' && !editItem && !isOptionsOpen) {
    return { type: 'open-add-modal', preventDefault: true };
  }

  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !editItem && !isOptionsOpen) {
    return { type: 'trigger-search', preventDefault: true };
  }

  if (e.altKey && (e.key === 's' || e.key === 'S' || e.key === 'ㄴ')) {
    return { type: 'toggle-stats', preventDefault: true };
  }
  if (e.altKey && (e.key === 'e' || e.key === 'E' || e.key === 'ㄷ')) {
    return { type: 'export-csv', preventDefault: true };
  }
  if (e.altKey && (e.key === 'd' || e.key === 'D' || e.key === 'ㅇ')) {
    return { type: 'export-db', preventDefault: true };
  }

  if (e.key === 'Escape') {
    if (isMonthPickerOpen) return { type: 'close-month-picker', preventDefault: false };
    if (isOptionsOpen) return { type: 'close-options-modal', preventDefault: false };
    if (editItem) return null;
    if (mobileActiveSheet !== 'none' || isMobileFormOpen) {
      return { type: 'close-mobile-sheets', preventDefault: false };
    }
    return { type: 'reset-filters', preventDefault: false };
  }

  if ((e.metaKey || (e.ctrlKey && !isInput)) && e.key === 'Backspace') {
    return { type: 'delete-latest', preventDefault: true };
  }

  return null;
}

export function dispatchGlobalHotkey(e, stateSnapshot, handlers = {}) {
  const isInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName);
  const action = resolveGlobalHotkeyAction(e, { ...stateSnapshot, isInput });
  if (!action) return null;
  if (action.preventDefault && typeof e.preventDefault === 'function') {
    e.preventDefault();
  }

  const handlerMap = {
    'close-add-modal': handlers.closeAddModal,
    'submit-add-modal': handlers.submitAddModal,
    'toggle-search-sheet': handlers.toggleSearchSheet,
    'open-add-modal': handlers.openAddModal,
    'trigger-search': handlers.triggerSearch,
    'toggle-stats': handlers.toggleStats,
    'export-csv': handlers.exportCsv,
    'export-db': handlers.exportDb,
    'close-month-picker': handlers.closeMonthPicker,
    'close-options-modal': handlers.closeOptionsModal,
    'close-mobile-sheets': handlers.closeMobileSheets,
    'reset-filters': handlers.resetFilters,
    'delete-latest': handlers.deleteLatest
  };
  handlerMap[action.type]?.();
  return action;
}
