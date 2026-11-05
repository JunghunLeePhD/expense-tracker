/**
 * <expense-options>
 * Manage category options (Country, Kind, Method, Owner)
 */
export class ExpenseOptions extends HTMLElement {
  constructor() {
    super();
    this.options = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="modal-backdrop" data-action="close"></div>
      <div class="modal-dialog modal-options" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3 class="modal-title">옵션 관리 (Manage Categories)</h3>
          <button type="button" class="btn-close" data-action="close" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">
          <form id="add-option-form" class="add-option-form">
            <select id="new-opt-category" required>
              <option value="country">Country (국가)</option>
              <option value="kind">Kind (분류)</option>
              <option value="method">Method (결제수단)</option>
              <option value="owner">Owner (소유자)</option>
            </select>
            <input type="text" id="new-opt-value" placeholder="옵션 이름 입력" required />
            <button type="submit" class="btn btn-primary">추가</button>
          </form>

          <div class="options-sections" id="options-container">
            <!-- Populated dynamically -->
          </div>
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close">닫기</button>
        </div>
      </div>
    `;

    this.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'close') {
        this.close();
      }

      const delBtn = e.target.closest('[data-delete-option-id]');
      if (delBtn) {
        const id = Number(delBtn.dataset.deleteOptionId);
        const name = delBtn.dataset.optionName;
        if (confirm(`'${name}' 옵션을 삭제하시겠습니까?`)) {
          this.dispatchEvent(new CustomEvent('delete-option', {
            bubbles: true,
            composed: true,
            detail: { id }
          }));
        }
      }
    });

    const form = this.querySelector('#add-option-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const catSelect = this.querySelector('#new-opt-category');
      const valInput = this.querySelector('#new-opt-value');
      const category = catSelect.value;
      const option = valInput.value.trim();

      if (!option) return;

      this.dispatchEvent(new CustomEvent('add-option', {
        bubbles: true,
        composed: true,
        detail: { category, option }
      }));

      valInput.value = '';
    });
  }

  setOptions(optionsList) {
    this.options = optionsList;
    this.renderOptionsList();
  }

  renderOptionsList() {
    const container = this.querySelector('#options-container');
    if (!container) return;

    const categories = ['Country', 'Kind', 'Method', 'Owner'];
    container.innerHTML = categories.map(cat => {
      const itemsInCat = this.options.filter(o => o.category.toLowerCase() === cat.toLowerCase());
      return `
        <div class="option-category-block">
          <h4 class="category-title">${cat} (${itemsInCat.length})</h4>
          <div class="option-chips">
            ${itemsInCat.map(o => `
              <span class="option-chip">
                <span class="chip-label">${o.option}</span>
                <button type="button" class="chip-delete" data-delete-option-id="${o.id}" data-option-name="${o.option}" title="삭제">&times;</button>
              </span>
            `).join('')}
            ${itemsInCat.length === 0 ? '<span class="empty-note">항목 없음</span>' : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  open() {
    this.renderOptionsList();
    this.classList.add('open');
  }

  close() {
    this.classList.remove('open');
  }
}

customElements.define('expense-options', ExpenseOptions);
