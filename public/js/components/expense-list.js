import { store } from '../store.js';
import { escapeHtml, formatCopyablePrice, formatCurrency, formatShortId, isCancellationItem, parseLinkedItemIds } from '../utils/format.js';
import { formatDateWithWeekday, getKoreanWeekday, getWeekdayIndex } from '../utils/date.js';
import { getInstallmentViewInfo } from '../utils/installment.js';
import { filterItemsByDate, filterItemsByKinds } from '../utils/stats.js';
import { copyTextToClipboard } from '../utils/csv.js';

const CARD_PROP_ICONS = {
  date: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line>',
  kind: '<path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line>',
  method: '<rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line>',
  owner: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle>',
  memo: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line>'
};

/**
 * <expense-list>
 * Renders items as a sortable table on desktop and responsive cards on mobile.
 * Subscribes autonomously to the reactive store.
 */
export class ExpenseList extends HTMLElement {
  constructor() {
    super();
    this.items = [];
    this.chartSelectedKinds = Array.isArray(store.getState().chartSelectedKinds)
      ? [...store.getState().chartSelectedKinds]
      : null;
    this.chartSelectedDate = store.getState().chartSelectedDate || null;
    this.chartSelectedDates = Array.isArray(store.getState().chartSelectedDates)
      ? [...store.getState().chartSelectedDates]
      : null;
    this.sortField = null; // 'date' | 'price' | null
    this.sortOrder = 'desc'; // 'asc' | 'desc'
    this._previousMonthTarget = null;
    this._unsubs = [];
    this._mobileMql = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(max-width: 768px)')
      : null;
    this._onViewportChange = null;
    this._copyFeedbackTimers = new WeakMap();
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="list-wrapper">
        <div class="desktop-table-container">
          <table class="expense-table" id="desktop-table">
            <thead class="expense-thead">
              <tr>
                <th class="col-id">ID</th>
                <th class="col-currency col-country">통화</th>
                <th class="col-date sortable" data-sort="date" title="날짜 정렬">
                  <span>날짜</span>
                  <span class="sort-icon" id="sort-date-icon">↕</span>
                </th>
                <th class="col-kind">분류</th>
                <th class="col-method">결제수단</th>
                <th class="col-owner">소유자</th>
                <th class="col-price sortable" data-sort="price" title="금액 정렬">
                  <span>금액</span>
                  <span class="sort-icon" id="sort-price-icon">↕</span>
                </th>
                <th class="col-memo">메모</th>
                <th class="col-actions">관리</th>
              </tr>
            </thead>
            <tbody id="desktop-tbody"></tbody>
          </table>
        </div>

        <div class="mobile-card-container" id="mobile-cards"></div>
        <div class="scroll-sentinel" id="scroll-sentinel" style="display: none;"></div>
        <div class="empty-state" id="empty-state" style="display: none;">
          <p>등록된 지출 내역이 없습니다.</p>
        </div>

        <!-- Scoped Installment Delete Confirmation Modal -->
        <div class="installment-delete-modal" id="installment-delete-modal" aria-hidden="true">
          <div class="modal-backdrop" data-inst-action="close"></div>
          <div class="modal-dialog installment-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="inst-del-title">
            <div class="modal-header">
              <h3 class="modal-title" id="inst-del-title">💳 할부 내역 삭제</h3>
              <button type="button" class="btn-close" data-inst-action="close" aria-label="Close">&times;</button>
            </div>
            <div class="modal-body">
              <div class="inst-del-summary" id="inst-del-summary"></div>
              <p class="inst-del-prompt">삭제할 할부 범위를 선택하세요.</p>
              <div class="inst-del-options">
                <button type="button" class="btn inst-del-btn" data-inst-scope="single" id="btn-del-inst-single"></button>
                <button type="button" class="btn inst-del-btn inst-del-warn" data-inst-scope="remaining" id="btn-del-inst-remaining"></button>
                <button type="button" class="btn btn-danger inst-del-btn" data-inst-scope="all" id="btn-del-inst-all"></button>
              </div>
            </div>
            <div class="modal-footer">
              <button type="button" class="btn btn-secondary" data-inst-action="close">취소</button>
            </div>
          </div>
        </div>

        <!-- Single Item Delete Confirmation Modal -->
        <div class="single-delete-modal" id="single-delete-modal" aria-hidden="true">
          <div class="modal-backdrop" data-single-del-action="close"></div>
          <div class="modal-dialog single-delete-dialog" role="dialog" aria-modal="true" aria-labelledby="single-del-title">
            <div class="modal-header">
              <h3 class="modal-title" id="single-del-title">🗑️ 지출 내역 삭제</h3>
              <button type="button" class="btn-close" data-single-del-action="close" aria-label="Close">&times;</button>
            </div>
            <div class="modal-body">
              <div class="inst-del-summary" id="single-del-summary"></div>
              <p class="inst-del-prompt">이 지출 내역을 삭제하시겠습니까? 삭제한 내역은 되돌릴 수 없습니다.</p>
            </div>
            <div class="modal-footer single-delete-footer">
              <button type="button" class="btn btn-secondary" data-single-del-action="close">취소</button>
              <button type="button" class="btn btn-danger" id="btn-confirm-single-delete" data-single-del-action="confirm">삭제하기</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindEvents();
    this.subscribeStore();
    this.setupObserver();
  }

  bindEvents() {
    this.addEventListener('click', (e) => this.handleClick(e));
    this.addEventListener('dblclick', (e) => this.handleDoubleClick(e));

    this._onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (this.querySelector('#installment-delete-modal')?.classList.contains('open')) {
        e.stopPropagation();
        this.closeInstallmentDeleteModal();
        return;
      }
      if (this.querySelector('#single-delete-modal')?.classList.contains('open')) {
        e.stopPropagation();
        this.closeSingleDeleteModal();
      }
    };
    window.addEventListener('keydown', this._onKeyDown, true);

    if (this._mobileMql) {
      this._onViewportChange = () => {
        if (this.items.length > 0) this.render();
      };
      if (this._mobileMql.addEventListener) {
        this._mobileMql.addEventListener('change', this._onViewportChange);
      } else if (this._mobileMql.addListener) {
        this._mobileMql.addListener(this._onViewportChange);
      }
    }
  }

  subscribeStore() {
    this._unsubs.push(
      store.subscribe('items', (items) => this.handleStoreItemsUpdate(items)),
      store.subscribe('isLoading', () => {
        if (this.items.length === 0) this.render();
      }),
      store.subscribe('pagination', () => this.renderSentinel()),
      store.subscribe('sort', (sortState) => {
        const nextField = sortState?.field || null;
        const nextOrder = sortState?.order || 'desc';
        if (this.sortField !== nextField || this.sortOrder !== nextOrder) {
          this.sortField = nextField;
          this.sortOrder = nextOrder;
          this.updateSortIcons();
        }
      }),
      store.subscribe('chartSelectedKinds', (kinds) => {
        this.chartSelectedKinds = Array.isArray(kinds) ? [...kinds] : null;
        this.render();
      }),
      store.subscribe('chartSelectedDate', (date) => {
        this.chartSelectedDate = date || null;
        this.render();
      }),
      store.subscribe('chartSelectedDates', (dates) => {
        this.chartSelectedDates = Array.isArray(dates) ? [...dates] : null;
        this.render();
      })
    );
  }

  handleClick(e) {
    if (e.target.closest('#btn-clear-chart-filter-empty')) {
      store.setChartSelectedKinds(null);
      store.setChartSelectedDate(null);
      return;
    }

    if (e.target.closest('#btn-load-more')) {
      this.triggerLoadMore();
      return;
    }
    if (e.target.closest('#btn-load-all')) {
      this.dispatchEvent(new CustomEvent('load-all-items', { bubbles: true, composed: true }));
      return;
    }
    if (e.target.closest('#btn-load-prev-month') || e.target.closest('#btn-load-prev-month-empty')) {
      this.dispatchEvent(new CustomEvent('load-prev-month', { bubbles: true, composed: true }));
      return;
    }

    const badge = e.target.closest('.clickable-badge');
    if (badge) {
      const type = badge.dataset.filterType;
      const value = badge.dataset.filterVal;
      if (type && value) {
        this.dispatchEvent(new CustomEvent('filter-by-badge', {
          bubbles: true,
          composed: true,
          detail: { type, value }
        }));
        return;
      }
    }

    const sortTh = e.target.closest('th.sortable');
    if (sortTh) {
      this.toggleSort(sortTh.dataset.sort);
      return;
    }

    const linkedBtn = e.target.closest('.btn-linked-item-ref');
    if (linkedBtn) {
      e.stopPropagation();
      const targetId = String(linkedBtn.dataset.linkedId || '').trim();
      if (targetId) {
        this.dispatchEvent(new CustomEvent('open-linked-item', {
          bubbles: true,
          composed: true,
          detail: { id: targetId }
        }));
      }
      return;
    }

    const delBtn = e.target.closest('[data-action="delete"]');
    if (delBtn) {
      const item = this.findItemById(delBtn.dataset.id);
      if (item) this.confirmAndDelete(item);
      return;
    }

    if (e.target.closest('[data-inst-action="close"]')) {
      this.closeInstallmentDeleteModal();
      return;
    }
    const instScopeBtn = e.target.closest('[data-inst-scope]');
    if (instScopeBtn) {
      this.executeInstallmentDelete(instScopeBtn.dataset.instScope);
      return;
    }

    if (e.target.closest('[data-single-del-action="close"]')) {
      this.closeSingleDeleteModal();
      return;
    }
    if (e.target.closest('[data-single-del-action="confirm"]')) {
      this.executeSingleDelete();
      return;
    }

    const editBtn = e.target.closest('[data-action="edit"]');
    if (editBtn) {
      const item = this.findItemById(editBtn.dataset.id);
      if (item) this.openEditForItem(item);
      return;
    }

    const copyIdBtn = e.target.closest('[data-action="copy-id"]');
    if (copyIdBtn) {
      this.handleCopyId(copyIdBtn);
      return;
    }

    const copyPriceBtn = e.target.closest('[data-action="copy-price"]');
    if (copyPriceBtn) {
      this.handleCopyPrice(copyPriceBtn);
    }
  }

  findItemById(id) {
    return this.items.find((i) => String(i.id) === String(id)) || null;
  }

  disconnectedCallback() {
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
    if (this._mobileMql && this._onViewportChange) {
      if (this._mobileMql.removeEventListener) {
        this._mobileMql.removeEventListener('change', this._onViewportChange);
      } else if (this._mobileMql.removeListener) {
        this._mobileMql.removeListener(this._onViewportChange);
      }
      this._onViewportChange = null;
    }
    if (this._onKeyDown) {
      window.removeEventListener('keydown', this._onKeyDown, true);
      this._onKeyDown = null;
    }
    this._unsubs.forEach((unsub) => unsub());
    this._unsubs = [];
  }

  isMobileViewport() {
    if (this._mobileMql && !this._mobileMql.addEventListener && !this._mobileMql.addListener) {
      return this._mobileMql.matches;
    }
    return true;
  }

  setPreviousMonthTarget(target) {
    this._previousMonthTarget = target && target.year && target.month
      ? { year: Number(target.year), month: Number(target.month) }
      : null;
    if (this.items.length === 0) {
      this.render();
    } else {
      this.renderSentinel();
    }
  }

  setupObserver() {
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }

    const sentinel = this.querySelector('#scroll-sentinel');
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;

    this._observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        this.triggerLoadMore();
      }
    }, { root: null, rootMargin: '250px', threshold: 0.05 });

    this._observer.observe(sentinel);
  }

  triggerLoadMore() {
    const pagination = store.getState().pagination || {};
    if (pagination.hasMore && !pagination.isLoadingMore && !store.getState().isLoading) {
      this.dispatchEvent(new CustomEvent('load-more-items', { bubbles: true, composed: true }));
    }
  }

  isSequentialAppend(prevItems, nextItems) {
    if (!Array.isArray(prevItems) || !Array.isArray(nextItems)) return false;
    if (prevItems.length === 0 || nextItems.length <= prevItems.length) return false;
    for (let i = 0; i < prevItems.length; i++) {
      const prev = prevItems[i];
      const next = nextItems[i];
      if (prev === next) continue;
      if (!prev || !next || prev.id !== next.id) return false;
      if (
        prev.date !== next.date ||
        prev.price !== next.price ||
        prev.kind !== next.kind ||
        prev.method !== next.method ||
        prev.owner !== next.owner ||
        (prev.currency || prev.country || '') !== (next.currency || next.country || '') ||
        (prev.memo || '') !== (next.memo || '') ||
        (prev.installment_group || '') !== (next.installment_group || '') ||
        Boolean(prev.is_cancellation) !== Boolean(next.is_cancellation) ||
        Boolean(prev.is_cancellation_confirmed) !== Boolean(next.is_cancellation_confirmed) ||
        (prev.linked_item_ids || '') !== (next.linked_item_ids || '') ||
        Number(prev.installment_index || 0) !== Number(next.installment_index || 0) ||
        Number(prev.installment_total || 0) !== Number(next.installment_total || 0) ||
        Number(prev.installment_total_price || 0) !== Number(next.installment_total_price || 0)
      ) {
        return false;
      }
    }
    return true;
  }

  getVisibleItems() {
    const effectiveDates = Array.isArray(this.chartSelectedDates) && this.chartSelectedDates.length > 0
      ? this.chartSelectedDates
      : this.chartSelectedDate;
    return filterItemsByDate(
      filterItemsByKinds(this.items, this.chartSelectedKinds),
      effectiveDates
    );
  }

  handleStoreItemsUpdate(items) {
    const nextItems = Array.isArray(items) ? items : [];
    if (this.chartSelectedKinds === null && !this.chartSelectedDate && this.isSequentialAppend(this.items, nextItems)) {
      const newChunk = nextItems.slice(this.items.length);
      this.appendRows(newChunk);
      this.items = nextItems;
      this.renderSentinel();
    } else {
      this.setItems(nextItems);
    }
  }

  setItems(items) {
    this.items = items || [];
    this.render();
    this.renderSentinel();
  }

  toggleSort(field) {
    if (this.sortField === field) {
      this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortField = field;
      this.sortOrder = 'desc';
    }
    this.updateSortIcons();
    this.dispatchEvent(new CustomEvent('sort-changed', {
      bubbles: true,
      composed: true,
      detail: { field: this.sortField, order: this.sortOrder }
    }));
  }

  updateSortIcons() {
    const dateIcon = this.querySelector('#sort-date-icon');
    const priceIcon = this.querySelector('#sort-price-icon');
    if (dateIcon) {
      dateIcon.textContent = this.sortField === 'date' ? (this.sortOrder === 'asc' ? '▲' : '▼') : '↕';
    }
    if (priceIcon) {
      priceIcon.textContent = this.sortField === 'price' ? (this.sortOrder === 'asc' ? '▲' : '▼') : '↕';
    }
  }

  getSortedItems() {
    if (!this.sortField) return this.items;
    return [...this.items].sort((a, b) => {
      let valA = a[this.sortField];
      let valB = b[this.sortField];
      if (this.sortField === 'price') {
        valA = Number(valA) || 0;
        valB = Number(valB) || 0;
      } else {
        valA = String(valA || '');
        valB = String(valB || '');
      }
      if (valA < valB) return this.sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return this.sortOrder === 'asc' ? 1 : -1;
      return 0;
    });
  }

  openEditForItem(item) {
    store.openEditModal(item);
    this.dispatchEvent(new CustomEvent('edit-item-request', {
      bubbles: true,
      composed: true,
      detail: { item }
    }));
  }

  confirmAndDelete(item) {
    const curr = item.currency || item.country || '';
    const formattedPrice = formatCurrency(item.price, curr);

    if (item.installment_group && Number(item.installment_total) > 1) {
      this.openInstallmentDeleteModal(item, curr, formattedPrice);
      return;
    }
    this.openSingleDeleteModal(item, curr, formattedPrice);
  }

  openSingleDeleteModal(item, curr, formattedPrice) {
    const modal = this.querySelector('#single-delete-modal');
    if (!modal) {
      this.dispatchEvent(new CustomEvent('delete-item', {
        bubbles: true,
        composed: true,
        detail: { id: item.id }
      }));
      return;
    }

    this._pendingSingleDeleteItem = item;
    const summaryEl = modal.querySelector('#single-del-summary');
    if (summaryEl) {
      const { displayMemo } = this.getInstallmentViewInfo(item, curr);
      const titleText = displayMemo || item.kind || '지출 내역';
      const metaParts = [formatDateWithWeekday(item.date), item.kind, item.method, item.owner].filter(Boolean);
      summaryEl.innerHTML = `
        <div class="single-del-top">
          <strong>${this.escape(titleText)}</strong>
          <span class="single-del-price">${this.escape(formattedPrice)}</span>
        </div>
        <div class="inst-del-meta">${this.escape(metaParts.join(' · '))}</div>
      `;
    }

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    modal.querySelector('#btn-confirm-single-delete')?.focus?.();
  }

  closeSingleDeleteModal() {
    const modal = this.querySelector('#single-delete-modal');
    if (modal) {
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'true');
    }
    this._pendingSingleDeleteItem = null;
  }

  executeSingleDelete() {
    const item = this._pendingSingleDeleteItem;
    this.closeSingleDeleteModal();
    if (!item) return;

    this.dispatchEvent(new CustomEvent('delete-item', {
      bubbles: true,
      composed: true,
      detail: { id: item.id }
    }));
  }

  openInstallmentDeleteModal(item, curr, formattedPrice) {
    const modal = this.querySelector('#installment-delete-modal');
    if (!modal) return;

    this._pendingDeleteItem = item;
    const idx = Number(item.installment_index) || 1;
    const total = Number(item.installment_total);
    const totalPriceStr = item.installment_total_price
      ? formatCurrency(item.installment_total_price, curr)
      : '';

    const summaryEl = modal.querySelector('#inst-del-summary');
    if (summaryEl) {
      summaryEl.innerHTML = `
        <div><strong>${this.escape(formatDateWithWeekday(item.date))}</strong> · ${this.escape(formattedPrice)}</div>
        <div class="inst-del-meta">${this.escape(item.memo || '할부 내역')}${totalPriceStr ? ` (총액 ${this.escape(totalPriceStr)})` : ''}</div>
      `;
    }

    const btnSingle = modal.querySelector('#btn-del-inst-single');
    const btnRemaining = modal.querySelector('#btn-del-inst-remaining');
    const btnAll = modal.querySelector('#btn-del-inst-all');

    if (btnSingle) btnSingle.textContent = `이 건만 삭제 (${idx}/${total}회차)`;
    if (btnRemaining) {
      btnRemaining.textContent = `남은 할부 모두 삭제 (${idx}~${total}회차)`;
      btnRemaining.style.display = idx < total ? 'block' : 'none';
    }
    if (btnAll) btnAll.textContent = `전체 할부 모두 삭제 (1~${total}회차)`;

    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
  }

  closeInstallmentDeleteModal() {
    const modal = this.querySelector('#installment-delete-modal');
    if (modal) {
      modal.classList.remove('open');
      modal.setAttribute('aria-hidden', 'true');
    }
    this._pendingDeleteItem = null;
  }

  executeInstallmentDelete(scope) {
    const item = this._pendingDeleteItem;
    this.closeInstallmentDeleteModal();
    if (!item) return;

    this.dispatchEvent(new CustomEvent('delete-installment', {
      bubbles: true,
      composed: true,
      detail: {
        id: item.id,
        groupId: item.installment_group,
        scope,
        fromIndex: Number(item.installment_index) || 1
      }
    }));
  }

  getInstallmentViewInfo(item, curr) {
    return getInstallmentViewInfo(item, curr);
  }

  deleteLatest() {
    const visibleItems = this.getVisibleItems();
    if (visibleItems.length > 0) {
      this.confirmAndDelete(visibleItems[0]);
    }
  }

  appendRows(newItems) {
    const desktopTbody = this.querySelector('#desktop-tbody');
    const mobileContainer = this.querySelector('#mobile-cards');
    if (!desktopTbody || !mobileContainer || !newItems || newItems.length === 0) return;

    if (this.isMobileViewport()) {
      mobileContainer.insertAdjacentHTML('beforeend', newItems.map((item) => this.renderMobileCard(item)).join(''));
    } else {
      desktopTbody.insertAdjacentHTML('beforeend', newItems.map((item) => this.renderDesktopRow(item)).join(''));
    }
  }

  renderCopyIdButton(item, extraClass = '') {
    if (!item || item.id === null || item.id === undefined) return '';
    const fullId = String(item.id).trim();
    if (!fullId) return '';
    const shortId = formatShortId(fullId, 4);
    const compactId = formatShortId(fullId, 2);
    const cls = extraClass ? `btn-copy-id ${extraClass}` : 'btn-copy-id';
    return `
      <button
        type="button"
        class="${cls}"
        data-action="copy-id"
        data-id="${this.escape(fullId)}"
        data-copy-value="${this.escape(fullId)}"
        title="클릭하여 전체 ID 복사 (${this.escape(fullId)})"
        aria-label="항목 ID ${this.escape(shortId)} 전체 복사"
      >
        <span class="id-prefix" aria-hidden="true">#</span><span class="id-text id-text-full">${this.escape(shortId)}</span><span class="id-text id-text-compact">${this.escape(compactId)}</span>
        <svg class="copy-id-icon copy-icon-default" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" stroke-width="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
        </svg>
        <svg class="copy-id-icon copy-icon-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <polyline points="20 6 9 17 4 12" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></polyline>
        </svg>
      </button>
    `;
  }

  renderCopyPriceButton(item, curr, extraClass = '', showLeadingIcon = false) {
    const formattedPrice = formatCurrency(item.price, curr);
    const copyValue = formatCopyablePrice(item.price);
    const cls = extraClass ? `btn-copy-price ${extraClass}` : 'btn-copy-price';
    const leadingIconHtml = showLeadingIcon
      ? `<svg class="card-prop-icon price-prop-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"></rect><circle cx="12" cy="12" r="2.5"></circle></svg>`
      : '';
    return `
      <button
        type="button"
        class="${cls}"
        data-action="copy-price"
        data-id="${this.escape(item.id)}"
        data-copy-value="${this.escape(copyValue)}"
        title="클릭하여 숫자 복사 (${this.escape(copyValue)})"
        aria-label="금액 ${this.escape(copyValue)} 복사"
      >
        ${leadingIconHtml}
        <span class="price-text">${this.escape(formattedPrice)}</span>
        <svg class="copy-price-icon copy-icon-default" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" stroke-width="2"></rect>
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
        </svg>
        <svg class="copy-price-icon copy-icon-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
          <polyline points="20 6 9 17 4 12" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></polyline>
        </svg>
      </button>
    `;
  }

  async handleCopyPrice(buttonEl) {
    if (!buttonEl) return;
    const item = this.findItemById(buttonEl.dataset.id);
    const copyValue = item ? formatCopyablePrice(item.price) : (buttonEl.dataset.copyValue || '');
    if (copyValue === '') return;

    const success = await copyTextToClipboard(copyValue);
    if (success) {
      const existingTimer = this._copyFeedbackTimers.get(buttonEl);
      if (existingTimer) clearTimeout(existingTimer);
      buttonEl.classList.add('is-copied');
      const timer = setTimeout(() => {
        buttonEl.classList.remove('is-copied');
        this._copyFeedbackTimers.delete(buttonEl);
      }, 1100);
      this._copyFeedbackTimers.set(buttonEl, timer);
    }

    this.dispatchEvent(new CustomEvent('price-copied', {
      bubbles: true,
      composed: true,
      detail: { value: copyValue, success, item }
    }));
  }

  async handleCopyId(buttonEl) {
    if (!buttonEl) return;
    const item = this.findItemById(buttonEl.dataset.id);
    const fullId = String(item?.id || buttonEl.dataset.copyValue || buttonEl.dataset.id || '').trim();
    if (!fullId) return;

    const success = await copyTextToClipboard(fullId);
    if (success) {
      const existingTimer = this._copyFeedbackTimers.get(buttonEl);
      if (existingTimer) clearTimeout(existingTimer);
      buttonEl.classList.add('is-copied');
      const timer = setTimeout(() => {
        buttonEl.classList.remove('is-copied');
        this._copyFeedbackTimers.delete(buttonEl);
      }, 1100);
      this._copyFeedbackTimers.set(buttonEl, timer);
    }

    this.dispatchEvent(new CustomEvent('id-copied', {
      bubbles: true,
      composed: true,
      detail: { value: fullId, shortId: formatShortId(fullId, 4), success, item }
    }));
  }

  renderDateWithWeekdayHtml(dateStr, { short = false, monthDayOnly = false } = {}) {
    const raw = String(dateStr || '').trim();
    if (!raw) return '';
    let base = raw;
    if (monthDayOnly && raw.length >= 10) {
      base = raw.slice(5, 10);
    } else if (short && raw.length >= 10) {
      base = raw.slice(2);
    }
    const weekday = getKoreanWeekday(raw);
    if (!weekday) return this.escape(base);
    const dayIdx = getWeekdayIndex(raw);
    const weekendCls = dayIdx === 0 ? ' is-sun' : (dayIdx === 6 ? ' is-sat' : '');
    return `${this.escape(base)} <span class="weekday-label${weekendCls}">(${this.escape(weekday)})</span>`;
  }

  renderFilterBadge(cls, filterType, value) {
    return `<span class="badge ${cls} clickable-badge" data-filter-type="${filterType}" data-filter-val="${this.escape(value)}" title="'${this.escape(value)}' 필터링">${this.escape(value)}</span>`;
  }

  getConnectedItemIds(item) {
    const directIds = parseLinkedItemIds(item?.linked_item_ids);
    const itemId = String(item?.id || '').trim();
    if (!itemId) return directIds;
    const reverseIds = (this.items || [])
      .filter((candidate) => (
        candidate?.id &&
        candidate.id !== itemId &&
        parseLinkedItemIds(candidate.linked_item_ids).includes(itemId)
      ))
      .map((candidate) => candidate.id);
    return parseLinkedItemIds([...directIds, ...reverseIds]).filter((id) => id !== itemId);
  }

  renderLinkedItemButtons(item) {
    const linkedIds = this.getConnectedItemIds(item);
    if (linkedIds.length === 0) return '';
    return linkedIds.map((id) => {
      const escapedId = this.escape(id);
      const shortId = this.escape(formatShortId(id));
      return `<button type="button" class="btn-linked-item-ref" data-linked-id="${escapedId}" title="연결된 항목 보기 (${escapedId})">🔗 #${shortId}</button>`;
    }).join('');
  }

  handleDoubleClick(e) {
    if (e.target.closest('button, a, input, select, textarea, .clickable-badge')) return;
    const cancelTarget = e.target.closest('.expense-card.is-cancellation, tr.item-row.is-cancellation');
    if (!cancelTarget) return;
    const id = String(cancelTarget.dataset.id || '').trim();
    if (!id) return;
    const item = this.items.find((it) => String(it?.id || '').trim() === id);
    this.dispatchEvent(new CustomEvent('toggle-cancellation-confirmed', {
      bubbles: true,
      composed: true,
      detail: {
        id,
        confirmed: !Boolean(item?.is_cancellation_confirmed)
      }
    }));
  }

  renderDesktopRow(item) {
    const curr = item.currency || item.country || '';
    const { badgeHtml, displayMemo } = this.getInstallmentViewInfo(item, curr);
    const isCancel = isCancellationItem(item);
    const isCancelConfirmed = isCancel && Boolean(item.is_cancellation_confirmed);
    const cancelBadgeHtml = isCancel
      ? (isCancelConfirmed
        ? '<span class="badge badge-cancellation is-confirmed"><span class="badge-cancel-icon" aria-hidden="true">✓ </span>취소 확인</span>'
        : '<span class="badge badge-cancellation"><span class="badge-cancel-icon" aria-hidden="true">↩️ </span>취소</span>')
      : '';
    const rowTitle = isCancel
      ? (isCancelConfirmed ? '더블클릭하여 취소 확인 해제' : '더블클릭하여 취소 확인 표시')
      : '';
    const linkedBtnsHtml = this.renderLinkedItemButtons(item);
    return `
      <tr class="item-row${isCancel ? ' is-cancellation' : ''}${isCancelConfirmed ? ' is-cancellation-confirmed' : ''}" data-id="${item.id}"${rowTitle ? ` title="${rowTitle}"` : ''}>
        <td class="col-id">${this.renderCopyIdButton(item)}</td>
        <td class="col-currency col-country">${this.renderFilterBadge('badge-country', 'currency', curr)}</td>
        <td class="col-date">${this.renderDateWithWeekdayHtml(item.date)}</td>
        <td class="col-kind">${this.renderFilterBadge('badge-kind', 'kind', item.kind)}</td>
        <td class="col-method">${this.renderFilterBadge('badge-method', 'method', item.method)}</td>
        <td class="col-owner">${this.renderFilterBadge('badge-owner', 'owner', item.owner)}</td>
        <td class="col-price">${this.renderCopyPriceButton(item, curr, isCancel ? 'is-cancellation' : '')}</td>
        <td class="col-memo" title="${this.escape(item.memo)}">${cancelBadgeHtml}${badgeHtml}${linkedBtnsHtml}${displayMemo ? `<span class="memo-text">${this.escape(displayMemo)}</span>` : ''}</td>
        <td class="col-actions">
          <div class="row-actions">
            <button type="button" class="btn-action btn-delete" data-action="delete" data-id="${item.id}" title="삭제">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
            <button type="button" class="btn-action btn-edit" data-action="edit" data-id="${item.id}" title="수정">
              <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </button>
          </div>
        </td>
      </tr>
    `;
  }

  renderCardPropertyBadge(cls, filterType, value, svgPathHtml) {
    if (!value) return '';
    return `<span class="badge ${cls} clickable-badge card-prop-badge" data-filter-type="${filterType}" data-filter-val="${this.escape(value)}" title="'${this.escape(value)}' 필터링"><svg class="card-prop-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svgPathHtml}</svg><span>${this.escape(value)}</span></span>`;
  }

  renderMobileCard(item) {
    const curr = item.currency || item.country || '';
    const { badgeHtml, displayMemo } = this.getInstallmentViewInfo(item, curr);
    const isCancel = isCancellationItem(item);
    const isCancelConfirmed = isCancel && Boolean(item.is_cancellation_confirmed);
    const cardTitle = isCancel
      ? (isCancelConfirmed ? '더블클릭하여 취소 확인 해제' : '더블클릭하여 취소 확인 표시')
      : '';
    const hasMemo = Boolean(displayMemo && displayMemo.trim());

    const kindBadgeHtml = this.renderCardPropertyBadge('badge-kind', 'kind', item.kind, CARD_PROP_ICONS.kind);
    const methodBadgeHtml = this.renderCardPropertyBadge('badge-method', 'method', item.method, CARD_PROP_ICONS.method);
    const ownerBadgeHtml = this.renderCardPropertyBadge('badge-owner', 'owner', item.owner, CARD_PROP_ICONS.owner);
    const linkedBtnsHtml = this.renderLinkedItemButtons(item);
    const memoTextHtml = hasMemo ? `<span class="card-memo">${this.escape(displayMemo)}</span>` : '';
    const memoRowHtml = (hasMemo || linkedBtnsHtml)
      ? `<div class="card-memo-row"><svg class="card-prop-icon card-memo-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CARD_PROP_ICONS.memo}</svg><div class="card-memo-content">${linkedBtnsHtml}${memoTextHtml}</div></div>`
      : '';

    const fullDate = String(item.date || '').trim();
    const fullDateLabel = formatDateWithWeekday(fullDate);
    const dateFilterAttrs = fullDate
      ? ` data-filter-type="date" data-filter-val="${this.escape(`${fullDate} ${fullDate}`)}" title="'${this.escape(fullDateLabel)}' 필터링"`
      : '';
    return `
      <div class="expense-card${isCancel ? ' is-cancellation' : ''}${isCancelConfirmed ? ' is-cancellation-confirmed' : ''}" data-id="${item.id}"${cardTitle ? ` title="${cardTitle}"` : ''}>
        <div class="card-main-band">
          <div class="card-content-col">
            <div class="card-top-row">
              <div class="card-top-left">
                <span class="card-date${fullDate ? ' clickable-badge' : ''}"${dateFilterAttrs}><svg class="card-prop-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CARD_PROP_ICONS.date}</svg><span class="card-date-full">${this.renderDateWithWeekdayHtml(fullDate, { short: true })}</span><span class="card-date-compact">${this.renderDateWithWeekdayHtml(fullDate, { monthDayOnly: true })}</span></span>
                ${badgeHtml}
              </div>
            </div>
            <div class="card-bottom-row">
              <div class="card-prop-left">
                ${ownerBadgeHtml}
                ${kindBadgeHtml}
                ${methodBadgeHtml}
              </div>
            </div>
          </div>
          <button type="button" class="btn-action btn-edit card-btn-edit" data-action="edit" data-id="${item.id}" title="수정" aria-label="수정">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
            </svg>
          </button>
          <button type="button" class="btn-action btn-delete card-btn-delete" data-action="delete" data-id="${item.id}" title="삭제" aria-label="삭제">
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </button>
        </div>
        <div class="card-price-row">
          ${this.renderCopyPriceButton(item, curr, isCancel ? 'card-price is-cancellation' : 'card-price', true)}
          ${this.renderCopyIdButton(item, 'card-id-copy')}
        </div>
        ${memoRowHtml}
      </div>
    `;
  }

  renderSentinel() {
    const sentinel = this.querySelector('#scroll-sentinel');
    if (!sentinel) return;

    const visibleItems = this.getVisibleItems();
    const hasChartFilter = Array.isArray(this.chartSelectedKinds) || Boolean(this.chartSelectedDate);
    const pagination = store.getState().pagination || {};
    const itemsCount = visibleItems.length;
    const total = pagination.totalItems || this.items.length;
    const hasMore = Boolean(pagination.hasMore);
    const isLoadingMore = Boolean(pagination.isLoadingMore);
    const prevTarget = this._previousMonthTarget;
    const prevMonthBtnHtml = prevTarget
      ? `
        <button type="button" class="btn btn-secondary btn-sm btn-load-prev-month" id="btn-load-prev-month" title="${prevTarget.year}년 ${prevTarget.month}월 내역 불러오기">
          📅 ${prevTarget.year}년 ${prevTarget.month}월 내역 불러오기
        </button>
      `
      : '';

    if (itemsCount === 0) {
      sentinel.innerHTML = '';
      sentinel.style.display = 'none';
      return;
    }

    sentinel.style.display = 'flex';

    if (isLoadingMore) {
      sentinel.innerHTML = `
        <div class="sentinel-card sentinel-loading">
          <span class="sentinel-spinner"></span>
          <span class="sentinel-text">내역을 불러오는 중... (${itemsCount.toLocaleString()} / ${total.toLocaleString()})</span>
        </div>
      `;
    } else if (hasMore) {
      sentinel.innerHTML = `
        <div class="sentinel-card sentinel-has-more">
          <div class="sentinel-info">
            <span class="sentinel-icon">⏬</span>
            <span class="sentinel-text">
              현재 <strong>${itemsCount.toLocaleString()}</strong>건 표시 중 (${hasChartFilter ? '로드됨' : '전체'} <strong>${(hasChartFilter ? this.items.length : total).toLocaleString()}</strong>건)
            </span>
          </div>
          <div class="sentinel-actions">
            <button type="button" class="btn btn-secondary btn-sm" id="btn-load-more" title="다음 1,000개 항목 불러오기">
              ⬇️ 다음 1,000개 불러오기
            </button>
            <button type="button" class="btn btn-primary btn-sm" id="btn-load-all" title="남은 모든 내역 한 번에 불러오기">
              ⚡ 전체 한 번에 불러오기
            </button>
          </div>
        </div>
      `;
    } else if (hasChartFilter) {
      const chartDateDesc = Array.isArray(this.chartSelectedDates) && this.chartSelectedDates.length > 1
        ? this.chartSelectedDates.map((d) => this.escape(d)).join(', ')
        : (this.chartSelectedDate ? this.escape(this.chartSelectedDate) : '');
      const chartFilterDesc = [
        Array.isArray(this.chartSelectedKinds) ? '분류' : '',
        chartDateDesc
      ].filter(Boolean).join(' · ');
      sentinel.innerHTML = `
        <div class="sentinel-card sentinel-end">
          <div class="sentinel-end-message">
            <span>✓</span>
            <span>그래프 필터 적용${chartFilterDesc ? ` (${chartFilterDesc})` : ''}: <strong>${itemsCount.toLocaleString()}</strong>건 표시 중 (전체 <strong>${this.items.length.toLocaleString()}</strong>건)</span>
          </div>
          ${prevMonthBtnHtml}
        </div>
      `;
    } else {
      sentinel.innerHTML = `
        <div class="sentinel-card sentinel-end">
          <div class="sentinel-end-message">
            <span>✓</span>
            <span>전체 <strong>${total.toLocaleString()}</strong>건의 지출 내역을 모두 불러왔습니다.</span>
          </div>
          ${prevMonthBtnHtml}
        </div>
      `;
    }
  }

  renderEmptyState(emptyState) {
    emptyState.style.display = 'block';

    if (store.getState().isLoading) {
      emptyState.innerHTML = `
        <div class="list-loading-state">
          <div class="list-loading-spinner"></div>
          <p class="list-loading-title">데이터를 불러오는 중입니다...</p>
          <p class="list-loading-subtitle">잠시만 기다려 주세요</p>
        </div>
      `;
      return;
    }

    const filters = store.getState().filters || {};
    const hasFilter = Object.entries(filters).some(([k, v]) => k !== 'limit' && Boolean(v && String(v).trim()));
    const hasNonDateFilter = Object.entries(filters).some(([k, v]) => k !== 'limit' && k !== 'date' && Boolean(v && String(v).trim()));
    const prevTarget = this._previousMonthTarget;
    const prevMonthBtnHtml = prevTarget
      ? `
        <button type="button" class="btn btn-primary btn-sm btn-load-prev-month" id="btn-load-prev-month-empty" style="margin-top: 0.6rem;">
          📅 ${prevTarget.year}년 ${prevTarget.month}월 내역 불러오기
        </button>
      `
      : '';

    if (hasFilter || prevTarget) {
      emptyState.innerHTML = `
        <p>선택된 기간 또는 조건에 일치하는 지출 내역이 없습니다.</p>
        <div class="empty-state-actions">
          ${prevMonthBtnHtml}
          ${(hasNonDateFilter || !prevTarget) ? `
            <button type="button" class="btn btn-secondary btn-sm" id="btn-show-all-empty" style="margin-top: 0.6rem;">
              🔄 필터 초기화
            </button>
          ` : ''}
        </div>
      `;
      emptyState.querySelector('#btn-show-all-empty')?.addEventListener('click', () => {
        this.dispatchEvent(new CustomEvent('reset-filters', { bubbles: true, composed: true }));
      });
    } else {
      emptyState.innerHTML = '<p>등록된 지출 내역이 없습니다.</p>';
    }
  }

  render() {
    const desktopTbody = this.querySelector('#desktop-tbody');
    const mobileContainer = this.querySelector('#mobile-cards');
    const emptyState = this.querySelector('#empty-state');

    if (!desktopTbody || !mobileContainer) return;

    this.updateSortIcons();

    const visibleItems = this.getVisibleItems();
    const hasChartFilter = Array.isArray(this.chartSelectedKinds) || Boolean(this.chartSelectedDate);

    if (this.items.length === 0) {
      desktopTbody.innerHTML = '';
      mobileContainer.innerHTML = '';
      this.renderEmptyState(emptyState);
      this.renderSentinel();
      return;
    }

    if (visibleItems.length === 0 && hasChartFilter) {
      desktopTbody.innerHTML = '';
      mobileContainer.innerHTML = '';
      emptyState.style.display = 'block';
      emptyState.innerHTML = `
        <p>그래프에서 선택된 조건에 해당하는 지출 내역이 없습니다.</p>
        <button type="button" class="btn btn-secondary btn-sm" id="btn-clear-chart-filter-empty" style="margin-top: 0.6rem;">
          🔄 그래프 필터 해제
        </button>
      `;
      this.renderSentinel();
      return;
    }

    emptyState.style.display = 'none';

    if (this.isMobileViewport()) {
      desktopTbody.innerHTML = '';
      mobileContainer.innerHTML = visibleItems.map((item) => this.renderMobileCard(item)).join('');
    } else {
      mobileContainer.innerHTML = '';
      desktopTbody.innerHTML = visibleItems.map((item) => this.renderDesktopRow(item)).join('');
    }

    this.renderSentinel();
  }

  escape(str) {
    return escapeHtml(str);
  }
}

customElements.define('expense-list', ExpenseList);
