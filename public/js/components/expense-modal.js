import { store } from '../store.js';
import { formatCurrency, formatNumberWithCommas, formatInputElementWithCommas } from '../api.js';

/**
 * <expense-modal>
 * Modal dialog for inspecting and updating an expense item.
 * Subscribes autonomously to the reactive store for options and edit target.
 */
export class ExpenseModal extends HTMLElement {
  constructor() {
    super();
    this.item = null;
    this.options = { countries: [], kinds: [], methods: [], owners: [] };
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="modal-backdrop" data-action="close"></div>
      <div class="modal-dialog" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3 class="modal-title">수정하기 (Edit Item)</h3>
          <button type="button" class="btn-close" data-action="close" aria-label="Close">&times;</button>
        </div>
        <form class="modal-body" id="edit-item-form">
          <div class="modal-installment-banner" id="modal-installment-banner" style="display: none;"></div>
          <div class="form-grid">
            <div class="form-group">
              <label for="modal-currency">통화 (Currency)</label>
              <select id="modal-currency" name="currency" required></select>
            </div>
            <div class="form-group">
              <label for="modal-date">날짜 (Date)</label>
              <input type="date" id="modal-date" name="date" required />
            </div>
            <div class="form-group">
              <label for="modal-kind">분류 (Kind)</label>
              <select id="modal-kind" name="kind" required></select>
            </div>
            <div class="form-group">
              <label for="modal-method">결제수단 (Method)</label>
              <select id="modal-method" name="method" required></select>
            </div>
            <div class="form-group">
              <label for="modal-owner">소유자 (Owner)</label>
              <select id="modal-owner" name="owner" required></select>
            </div>
            <div class="form-group">
              <label for="modal-price">금액 (Price)</label>
              <input type="text" id="modal-price" name="price" inputmode="decimal" required />
            </div>
            <div class="form-group full-width">
              <label for="modal-memo">메모 (Memo)</label>
              <input type="text" id="modal-memo" name="memo" placeholder="메모 입력" />
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-action="close">취소</button>
            <button type="submit" class="btn btn-primary">저장</button>
          </div>
        </form>
      </div>
    `;

    this._unsubs.push(
      store.subscribe('groupedOptions', (opts) => {
        if (opts) this.options = opts;
      })
    );

    this._unsubs.push(
      store.subscribe('editItem', (item) => {
        if (item) {
          this.open(item);
        } else {
          this.close(false);
        }
      })
    );

    this.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'close') {
        this.close();
      }
    });

    const form = this.querySelector('#edit-item-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleSave();
    });

    const modalPriceInput = this.querySelector('#modal-price');
    modalPriceInput?.addEventListener('input', () => {
      formatInputElementWithCommas(modalPriceInput);
    });

    // Close on Escape
    this._onKeyDown = (e) => {
      if (e.key === 'Escape' && this.classList.contains('open')) {
        this.close();
      }
    };
    window.addEventListener('keydown', this._onKeyDown);
  }

  disconnectedCallback() {
    window.removeEventListener('keydown', this._onKeyDown);
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  setOptions(groupedOptions) {
    this.options = groupedOptions;
  }

  open(item, groupedOptions) {
    this.item = item;
    if (groupedOptions) {
      this.options = groupedOptions;
    }

    const populateSelect = (selectId, list, currentVal) => {
      const select = this.querySelector(`#${selectId}`);
      if (!select) return;
      select.innerHTML = (list || [])
        .map(opt => `<option value="${opt}" ${opt === currentVal ? 'selected' : ''}>${opt}</option>`)
        .join('');
    };

    const currVal = item.currency || item.country || '';
    const currList = this.options.currencies || this.options.countries || [];
    populateSelect('modal-currency', currList, currVal);
    populateSelect('modal-country', currList, currVal);
    populateSelect('modal-kind', this.options.kinds, item.kind);
    populateSelect('modal-method', this.options.methods, item.method);
    populateSelect('modal-owner', this.options.owners, item.owner);

    this.querySelector('#modal-date').value = item.date || '';
    this.querySelector('#modal-price').value = formatNumberWithCommas(item.price ?? '');
    this.querySelector('#modal-memo').value = item.memo || '';

    const banner = this.querySelector('#modal-installment-banner');
    if (banner) {
      if (item.installment_group && Number(item.installment_total) > 1) {
        const idx = Number(item.installment_index) || 1;
        const total = Number(item.installment_total);
        const totalPriceStr = item.installment_total_price
          ? ` · 총 결제액 ${formatCurrency(item.installment_total_price, currVal)}`
          : '';
        banner.textContent = `💳 할부 내역 (${idx}/${total}회차${totalPriceStr})`;
        banner.style.display = 'block';
      } else {
        banner.textContent = '';
        banner.style.display = 'none';
      }
    }

    this.classList.add('open');
    this.querySelector('#modal-price').focus();
  }

  close(syncStore = true) {
    this.classList.remove('open');
    if (syncStore && store.getState().editItem) {
      store.closeEditModal();
    }
  }

  handleSave() {
    if (!this.item) return;

    const currency = this.querySelector('#modal-currency')?.value || this.querySelector('#modal-country')?.value || '';
    const country = currency;
    const date = this.querySelector('#modal-date').value;
    const kind = this.querySelector('#modal-kind').value;
    const method = this.querySelector('#modal-method').value;
    const owner = this.querySelector('#modal-owner').value;
    const price = this.querySelector('#modal-price').value;
    const memo = this.querySelector('#modal-memo').value;

    this.dispatchEvent(new CustomEvent('save-item', {
      bubbles: true,
      composed: true,
      detail: {
        id: this.item.id,
        currency,
        country,
        date,
        kind,
        method,
        owner,
        price,
        memo
      }
    }));

    this.close();
  }
}

customElements.define('expense-modal', ExpenseModal);
