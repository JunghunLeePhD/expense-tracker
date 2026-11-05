/**
 * <expense-list>
 * Renders items as a table on desktop and responsive cards on mobile
 */
export class ExpenseList extends HTMLElement {
  constructor() {
    super();
    this.items = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="list-wrapper">
        <!-- Desktop Table View -->
        <div class="desktop-table-container">
          <table class="expense-table" id="desktop-table">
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

    this.addEventListener('click', (e) => {
      const delBtn = e.target.closest('[data-action="delete"]');
      if (delBtn) {
        const id = Number(delBtn.dataset.id);
        const item = this.items.find(i => i.id === id);
        if (item) {
          this.confirmAndDelete(item);
        }
        return;
      }

      const editBtn = e.target.closest('[data-action="edit"]');
      if (editBtn) {
        const id = Number(editBtn.dataset.id);
        const item = this.items.find(i => i.id === id);
        if (item) {
          this.dispatchEvent(new CustomEvent('edit-item-request', {
            bubbles: true,
            composed: true,
            detail: { item }
          }));
        }
      }
    });
  }

  setItems(items) {
    this.items = items || [];
    this.render();
  }

  confirmAndDelete(item) {
    const isConfirmed = confirm(
      `정말 삭제하시겠습니까?:\n${item.country}, ${item.date}, ${item.kind}, ${item.method}, ${item.owner}, ${item.price}, ${item.memo}`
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

    if (this.items.length === 0) {
      desktopTbody.innerHTML = '';
      mobileContainer.innerHTML = '';
      emptyState.style.display = 'block';
      return;
    }

    emptyState.style.display = 'none';

    // 1. Render Desktop Rows
    desktopTbody.innerHTML = this.items.map(item => `
      <tr class="item-row" data-id="${item.id}">
        <td class="col-country">${this.escape(item.country)}</td>
        <td class="col-date">${this.escape(item.date)}</td>
        <td class="col-kind">${this.escape(item.kind)}</td>
        <td class="col-method">${this.escape(item.method)}</td>
        <td class="col-owner"><span class="badge badge-owner">${this.escape(item.owner)}</span></td>
        <td class="col-price">${Number(item.price).toLocaleString()}</td>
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
    `).join('');

    // 2. Render Mobile Cards
    mobileContainer.innerHTML = this.items.map(item => `
      <div class="expense-card" data-id="${item.id}">
        <div class="card-header">
          <div class="card-badges">
            <span class="badge badge-owner">${this.escape(item.owner)}</span>
            <span class="badge badge-kind">${this.escape(item.kind)}</span>
            <span class="badge badge-method">${this.escape(item.method)}</span>
            <span class="badge badge-country">${this.escape(item.country)}</span>
          </div>
          <div class="card-price">${Number(item.price).toLocaleString()}</div>
        </div>
        <div class="card-body">
          <div class="card-date">${this.escape(item.date)}</div>
          ${item.memo ? `<div class="card-memo">${this.escape(item.memo)}</div>` : ''}
        </div>
        <div class="card-footer">
          <button type="button" class="btn btn-sm btn-edit" data-action="edit" data-id="${item.id}">수정</button>
          <button type="button" class="btn btn-sm btn-delete" data-action="delete" data-id="${item.id}">삭제</button>
        </div>
      </div>
    `).join('');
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
