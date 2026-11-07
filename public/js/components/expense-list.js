import { store } from '../store.js';
import { formatCurrency } from '../api.js';

/**
 * <expense-list>
 * Renders items as a sortable table on desktop and responsive cards on mobile.
 * Subscribes autonomously to the reactive store.
 */
export class ExpenseList extends HTMLElement {
  constructor() {
    super();
    this.items = [];
    this.sortField = null; // 'date' | 'price' | null
    this.sortOrder = 'desc'; // 'asc' | 'desc'
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="list-wrapper">
        <!-- Desktop Table View -->
        <div class="desktop-table-container">
          <table class="expense-table" id="desktop-table">
            <thead class="expense-thead">
              <tr>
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
            <tbody id="desktop-tbody">
              <!-- Rendered dynamically -->
            </tbody>
          </table>
        </div>

        <!-- Mobile Card View -->
        <div class="mobile-card-container" id="mobile-cards">
          <!-- Rendered dynamically -->
        </div>

        <div class="empty-state" id="empty-state" style="display: none;">
          <p>등록된 지출 내역이 없습니다.</p>
        </div>
      </div>
    `;

    // Click handler for Delete, Edit, Sorting, and Badge Filtering
    this.addEventListener('click', (e) => {
      // Interactive Badge Filtering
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

      // Sortable Column Header
      const sortTh = e.target.closest('th.sortable');
      if (sortTh) {
        const field = sortTh.dataset.sort;
        this.toggleSort(field);
        return;
      }

      // Delete action (fixed: using string ID)
      const delBtn = e.target.closest('[data-action="delete"]');
      if (delBtn) {
        const id = delBtn.dataset.id;
        const item = this.items.find(i => String(i.id) === String(id));
        if (item) {
          this.confirmAndDelete(item);
        }
        return;
      }

      // Edit action
      const editBtn = e.target.closest('[data-action="edit"]');
      if (editBtn) {
        const id = editBtn.dataset.id;
        const item = this.items.find(i => String(i.id) === String(id));
        if (item) {
          store.openEditModal(item);
          this.dispatchEvent(new CustomEvent('edit-item-request', {
            bubbles: true,
            composed: true,
            detail: { item }
          }));
        }
      }
    });

    // Reactive subscriptions to store
    this._unsubs.push(
      store.subscribe('items', (items) => {
        this.setItems(items);
      })
    );

    this._unsubs.push(
      store.subscribe('isLoading', (isLoading) => {
        if (this.items.length === 0) {
          this.render();
        }
      })
    );
  }

  disconnectedCallback() {
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  setItems(items) {
    this.items = items || [];
    this.render();
  }

  toggleSort(field) {
    if (this.sortField === field) {
      this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortField = field;
      this.sortOrder = 'desc';
    }
    this.render();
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

  confirmAndDelete(item) {
    const curr = item.currency || item.country || '';
    const formattedPrice = formatCurrency(item.price, curr);
    const isConfirmed = confirm(
      `정말 삭제하시겠습니까?:\n${curr}, ${item.date}, ${item.kind}, ${item.method}, ${item.owner}, ${formattedPrice}, ${item.memo}`
    );
    if (isConfirmed) {
      this.dispatchEvent(new CustomEvent('delete-item', {
        bubbles: true,
        composed: true,
        detail: { id: item.id }
      }));
    }
  }

  deleteLatest() {
    if (this.items && this.items.length > 0) {
      this.confirmAndDelete(this.items[0]);
    }
  }

  render() {
    const desktopTbody = this.querySelector('#desktop-tbody');
    const mobileContainer = this.querySelector('#mobile-cards');
    const emptyState = this.querySelector('#empty-state');

    if (!desktopTbody || !mobileContainer) return;

    // Update sort icons
    const dateIcon = this.querySelector('#sort-date-icon');
    const priceIcon = this.querySelector('#sort-price-icon');
    if (dateIcon) {
      dateIcon.textContent = this.sortField === 'date' ? (this.sortOrder === 'asc' ? '▲' : '▼') : '↕';
    }
    if (priceIcon) {
      priceIcon.textContent = this.sortField === 'price' ? (this.sortOrder === 'asc' ? '▲' : '▼') : '↕';
    }

    if (this.items.length === 0) {
      desktopTbody.innerHTML = '';
      mobileContainer.innerHTML = '';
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
      if (hasFilter) {
        emptyState.innerHTML = `
          <p>선택된 기간 또는 조건에 일치하는 지출 내역이 없습니다.</p>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-show-all-empty" style="margin-top: 0.6rem;">
            🔍 전체 기간 내역 보기 (Show All)
          </button>
        `;
        emptyState.querySelector('#btn-show-all-empty')?.addEventListener('click', () => {
          this.dispatchEvent(new CustomEvent('reset-filters', { bubbles: true, composed: true }));
        });
      } else {
        emptyState.innerHTML = '<p>등록된 지출 내역이 없습니다.</p>';
      }
      return;
    }

    emptyState.style.display = 'none';

    const displayItems = this.getSortedItems();

    // 1. Render Desktop Rows
    desktopTbody.innerHTML = displayItems.map(item => {
      const curr = item.currency || item.country || '';
      return `
      <tr class="item-row" data-id="${item.id}">
        <td class="col-currency col-country">
          <span class="badge badge-country clickable-badge" data-filter-type="currency" data-filter-val="${this.escape(curr)}" title="'${this.escape(curr)}' 필터링">
            ${this.escape(curr)}
          </span>
        </td>
        <td class="col-date">${this.escape(item.date)}</td>
        <td class="col-kind">
          <span class="badge badge-kind clickable-badge" data-filter-type="kind" data-filter-val="${this.escape(item.kind)}" title="'${this.escape(item.kind)}' 필터링">
            ${this.escape(item.kind)}
          </span>
        </td>
        <td class="col-method">
          <span class="badge badge-method clickable-badge" data-filter-type="method" data-filter-val="${this.escape(item.method)}" title="'${this.escape(item.method)}' 필터링">
            ${this.escape(item.method)}
          </span>
        </td>
        <td class="col-owner">
          <span class="badge badge-owner clickable-badge" data-filter-type="owner" data-filter-val="${this.escape(item.owner)}" title="'${this.escape(item.owner)}' 필터링">
            ${this.escape(item.owner)}
          </span>
        </td>
        <td class="col-price">${formatCurrency(item.price, curr)}</td>
        <td class="col-memo" title="${this.escape(item.memo)}">${this.escape(item.memo)}</td>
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
    }).join('');

    // 2. Render Mobile Cards
    mobileContainer.innerHTML = displayItems.map(item => {
      const curr = item.currency || item.country || '';
      return `
      <div class="expense-card" data-id="${item.id}">
        <div class="card-header">
          <div class="card-badges">
            <span class="badge badge-owner clickable-badge" data-filter-type="owner" data-filter-val="${this.escape(item.owner)}" title="'${this.escape(item.owner)}' 필터링">${this.escape(item.owner)}</span>
            <span class="badge badge-kind clickable-badge" data-filter-type="kind" data-filter-val="${this.escape(item.kind)}" title="'${this.escape(item.kind)}' 필터링">${this.escape(item.kind)}</span>
            <span class="badge badge-method clickable-badge" data-filter-type="method" data-filter-val="${this.escape(item.method)}" title="'${this.escape(item.method)}' 필터링">${this.escape(item.method)}</span>
            <span class="badge badge-country clickable-badge" data-filter-type="currency" data-filter-val="${this.escape(curr)}" title="'${this.escape(curr)}' 필터링">${this.escape(curr)}</span>
          </div>
          <div class="card-price">${formatCurrency(item.price, curr)}</div>
        </div>
        <div class="card-body">
          <div class="card-date">${this.escape(item.date)}</div>
          ${item.memo ? `<div class="card-memo">${this.escape(item.memo)}</div>` : ''}
        </div>
        <div class="card-footer">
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
        </div>
      </div>
    `;
    }).join('');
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
}

customElements.define('expense-list', ExpenseList);
