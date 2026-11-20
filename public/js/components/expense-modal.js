import { store } from '../store.js';
import { api, getAiInputFileUrl, formatCurrency, formatNumberWithCommas, formatInputElementWithCommas, computeDefaultInstallmentSplit, computeInstallmentSchedule } from '../api.js';

/**
 * <expense-modal>
 * Modal dialog for inspecting and updating an expense item.
 * Regular (non-installment) items can be converted into a multi-month installment.
 * Subscribes autonomously to the reactive store for options and edit target.
 */
export class ExpenseModal extends HTMLElement {
  constructor() {
    super();
    this.item = null;
    this.options = { countries: [], kinds: [], methods: [], owners: [] };
    this.isConvertingToInstallment = false;
    this._aiSourceToken = 0;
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
              <label for="modal-price" id="modal-price-label">금액 (Price)</label>
              <input type="text" id="modal-price" name="price" inputmode="decimal" required />
            </div>
            <div class="form-group full-width">
              <label for="modal-memo">메모 (Memo)</label>
              <input type="text" id="modal-memo" name="memo" placeholder="메모 입력" />
            </div>
          </div>
          <div class="modal-installment-convert" id="modal-installment-convert">
            <button type="button" class="btn-installment-toggle" id="modal-btn-toggle-installment" aria-pressed="false" title="이 결제를 할부로 전환">💳 할부로 전환</button>
            <div class="installment-panel" id="modal-installment-panel" style="display: none;">
              <div class="installment-inputs-row">
                <div class="installment-field">
                  <label class="installment-label" for="modal-installment-months">개월수 (2~120)</label>
                  <input type="number" id="modal-installment-months" min="2" max="120" step="1" placeholder="예: 3" />
                </div>
                <div class="installment-field installment-first-field">
                  <label class="installment-label" for="modal-installment-first">첫 달 금액 (1회차)</label>
                  <input type="text" id="modal-installment-first" inputmode="decimal" placeholder="자동 계산 / 수정 가능" />
                </div>
                <div class="installment-field installment-monthly-field">
                  <label class="installment-label" for="modal-installment-monthly">나머지 달 금액 (2회차~)</label>
                  <input type="text" id="modal-installment-monthly" inputmode="decimal" placeholder="자동 계산 / 수정 가능" />
                </div>
              </div>
              <div class="installment-preview" id="modal-installment-preview">
                개월수를 입력하면 월 평균(내림)으로 자동 계산되며, 첫 달이 나머지 금액을 흡수합니다.
              </div>
            </div>
          </div>
          <div class="modal-ai-source" id="modal-ai-source" style="display: none;"></div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" data-action="close">취소</button>
            <button type="submit" class="btn btn-primary" id="modal-btn-save">저장</button>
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
      if (this.isConvertingToInstallment) {
        this.autofillInstallmentSplit();
      }
    });

    this.querySelector('#modal-btn-toggle-installment')?.addEventListener('click', () => {
      this.setConvertMode(!this.isConvertingToInstallment);
    });

    this.querySelector('#modal-installment-months')?.addEventListener('input', () => {
      this.autofillInstallmentSplit();
    });

    const firstInput = this.querySelector('#modal-installment-first');
    firstInput?.addEventListener('input', () => {
      formatInputElementWithCommas(firstInput);
      this.recalculateMonthlyFromFirst();
    });

    const monthlyInput = this.querySelector('#modal-installment-monthly');
    monthlyInput?.addEventListener('input', () => {
      formatInputElementWithCommas(monthlyInput);
      this.recalculateFirstFromMonthly();
    });

    ['#modal-date', '#modal-memo'].forEach((sel) => {
      this.querySelector(sel)?.addEventListener('input', () => this.updateInstallmentPreview());
    });
    this.querySelector('#modal-currency')?.addEventListener('change', () => this.updateInstallmentPreview());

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

    // Conversion to installment is only offered for regular (non-installment) items
    const convertWrap = this.querySelector('#modal-installment-convert');
    if (convertWrap) {
      convertWrap.style.display = item.installment_group ? 'none' : 'block';
    }
    ['#modal-installment-months', '#modal-installment-first', '#modal-installment-monthly'].forEach((sel) => {
      const el = this.querySelector(sel);
      if (el) el.value = '';
    });
    this.setConvertMode(false);
    this.loadAiSourcePreview(item);

    this.classList.add('open');
    if (typeof window === 'undefined' || window.innerWidth > 768) {
      this.querySelector('#modal-price')?.focus();
    }
  }

  setConvertMode(enabled) {
    this.isConvertingToInstallment = Boolean(enabled) && !!this.item && !this.item.installment_group;
    const on = this.isConvertingToInstallment;
    const btn = this.querySelector('#modal-btn-toggle-installment');
    const panel = this.querySelector('#modal-installment-panel');
    const priceLabel = this.querySelector('#modal-price-label');
    const saveBtn = this.querySelector('#modal-btn-save');

    if (btn) {
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    if (panel) panel.style.display = on ? 'block' : 'none';
    if (priceLabel) priceLabel.textContent = on ? '총 금액 (Total)' : '금액 (Price)';
    if (saveBtn) saveBtn.textContent = on ? '할부로 저장' : '저장';
    ['#modal-installment-months', '#modal-installment-first', '#modal-installment-monthly'].forEach((sel) => {
      const el = this.querySelector(sel);
      if (el) el.required = on;
    });

    if (on) {
      const monthsInput = this.querySelector('#modal-installment-months');
      if (monthsInput && monthsInput.value.trim()) {
        this.autofillInstallmentSplit();
      } else {
        this.updateInstallmentPreview();
        monthsInput?.focus();
      }
    }
  }

  autofillInstallmentSplit() {
    if (!this.isConvertingToInstallment) return;
    const totalRaw = this.querySelector('#modal-price')?.value || '';
    const monthsRaw = this.querySelector('#modal-installment-months')?.value || '';
    const firstInput = this.querySelector('#modal-installment-first');
    const monthlyInput = this.querySelector('#modal-installment-monthly');
    if (!firstInput || !monthlyInput) return;

    const split = computeDefaultInstallmentSplit(totalRaw, monthsRaw);
    if (!split.valid) {
      firstInput.value = '';
      monthlyInput.value = '';
    } else {
      firstInput.value = formatNumberWithCommas(split.firstMonthPrice);
      monthlyInput.value = formatNumberWithCommas(split.monthlyPrice);
    }
    this.updateInstallmentPreview();
  }

  recalculateFirstFromMonthly() {
    const split = computeDefaultInstallmentSplit(
      this.querySelector('#modal-price')?.value || '',
      this.querySelector('#modal-installment-months')?.value || ''
    );
    const firstInput = this.querySelector('#modal-installment-first');
    const monthlyRaw = (this.querySelector('#modal-installment-monthly')?.value || '').trim();
    if (split.valid && firstInput) {
      if (!monthlyRaw) {
        firstInput.value = '';
      } else {
        const nMonthly = Number(monthlyRaw.replace(/,/g, ''));
        if (Number.isFinite(nMonthly) && nMonthly >= 0) {
          const first = Math.round((split.totalPrice - nMonthly * (split.months - 1)) * 1000000) / 1000000;
          firstInput.value = formatNumberWithCommas(first);
        }
      }
    }
    this.updateInstallmentPreview();
  }

  recalculateMonthlyFromFirst() {
    const split = computeDefaultInstallmentSplit(
      this.querySelector('#modal-price')?.value || '',
      this.querySelector('#modal-installment-months')?.value || ''
    );
    const monthlyInput = this.querySelector('#modal-installment-monthly');
    const firstRaw = (this.querySelector('#modal-installment-first')?.value || '').trim();
    if (split.valid && monthlyInput) {
      if (!firstRaw) {
        monthlyInput.value = '';
      } else {
        const nFirst = Number(firstRaw.replace(/,/g, ''));
        if (Number.isFinite(nFirst) && nFirst >= 0) {
          const monthly = Math.max(0, Math.floor((split.totalPrice - nFirst) / (split.months - 1)));
          monthlyInput.value = formatNumberWithCommas(monthly);
        }
      }
    }
    this.updateInstallmentPreview();
  }

  getInstallmentSchedule() {
    return computeInstallmentSchedule({
      totalPrice: (this.querySelector('#modal-price')?.value || '').trim(),
      firstMonthPrice: (this.querySelector('#modal-installment-first')?.value || '').trim(),
      monthlyPrice: (this.querySelector('#modal-installment-monthly')?.value || '').trim(),
      months: (this.querySelector('#modal-installment-months')?.value || '').trim(),
      startDate: this.querySelector('#modal-date')?.value || '',
      memo: (this.querySelector('#modal-memo')?.value || '').trim()
    });
  }

  updateInstallmentPreview() {
    if (!this.isConvertingToInstallment) return;
    const previewEl = this.querySelector('#modal-installment-preview');
    if (!previewEl) return;

    const currency = this.querySelector('#modal-currency')?.value || '';
    const monthsRaw = (this.querySelector('#modal-installment-months')?.value || '').trim();
    const firstRaw = (this.querySelector('#modal-installment-first')?.value || '').trim();
    const monthlyRaw = (this.querySelector('#modal-installment-monthly')?.value || '').trim();

    if (!monthsRaw || !firstRaw || !monthlyRaw) {
      previewEl.classList.remove('is-error', 'is-valid');
      previewEl.textContent = '개월수를 입력하면 월 평균(내림)으로 자동 계산되며, 첫 달이 나머지 금액을 흡수합니다.';
      return;
    }

    const res = this.getInstallmentSchedule();
    if (!res.valid) {
      previewEl.classList.remove('is-valid');
      previewEl.classList.add('is-error');
      previewEl.textContent = `⚠️ ${res.error}`;
      return;
    }

    const { firstMonthPrice, monthlyPrice, totalPrice, months, schedule } = res;
    const secondYm = schedule[1].date.slice(0, 7);
    const lastYm = schedule[months - 1].date.slice(0, 7);
    const rangeLabel = months === 2 ? secondYm : `${secondYm} ~ ${lastYm}`;

    previewEl.classList.remove('is-error');
    previewEl.classList.add('is-valid');
    previewEl.innerHTML =
      `<span>1회차 (${schedule[0].date}): <strong>${formatCurrency(firstMonthPrice, currency)}</strong></span>` +
      `<span class="preview-sep">·</span>` +
      `<span>2~${months}회차 (${rangeLabel}): <strong>${formatCurrency(monthlyPrice, currency)}</strong>/월</span>` +
      `<span class="preview-sep">·</span>` +
      `<span>총액 ${formatCurrency(totalPrice, currency)}</span>`;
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

  async loadAiSourcePreview(item) {
    const container = this.querySelector('#modal-ai-source');
    if (!container) return;

    const token = ++this._aiSourceToken;
    if (!item || !item.ai_input) {
      container.innerHTML = '';
      container.style.display = 'none';
      return;
    }

    container.style.display = 'block';
    container.innerHTML = '<div class="modal-ai-source-header">✨ AI 입력 원본 불러오는 중...</div>';

    try {
      const rec = await api.getAiInput(item.ai_input);
      if (token !== this._aiSourceToken || !this.classList.contains('open')) return;
      if (!rec) {
        container.innerHTML = '';
        container.style.display = 'none';
        return;
      }

      const fileUrl = getAiInputFileUrl(rec);
      const isImage = rec.input_type === 'image';
      const headerLabel = isImage
        ? `✨ AI 이미지 원본${rec.source_filename ? ` (${this.escape(rec.source_filename)})` : ''}`
        : `✨ AI 텍스트 원본${rec.source_filename ? ` (${this.escape(rec.source_filename)})` : ''}`;

      if (isImage && fileUrl) {
        container.innerHTML = `
          <div class="modal-ai-source-header">
            <span>${headerLabel}</span>
            <a class="modal-ai-source-link" href="${this.escape(fileUrl)}" target="_blank" rel="noopener noreferrer">원본 열기 ↗</a>
          </div>
          <a href="${this.escape(fileUrl)}" target="_blank" rel="noopener noreferrer" class="modal-ai-source-thumb-link">
            <img src="${this.escape(fileUrl)}" alt="영수증 원본 이미지" class="modal-ai-source-thumb" />
          </a>
        `;
      } else {
        const textBody = rec.source_text
          ? `<pre class="modal-ai-source-text">${this.escape(rec.source_text)}</pre>`
          : '<div class="modal-ai-source-empty">원본 텍스트 정보가 없습니다.</div>';
        container.innerHTML = `
          <div class="modal-ai-source-header">
            <span>${headerLabel}</span>
            ${fileUrl ? `<a class="modal-ai-source-link" href="${this.escape(fileUrl)}" target="_blank" rel="noopener noreferrer">파일 열기 ↗</a>` : ''}
          </div>
          ${textBody}
        `;
      }
    } catch (_) {
      if (token !== this._aiSourceToken) return;
      container.innerHTML = '<div class="modal-ai-source-empty">AI 입력 원본을 불러오지 못했습니다.</div>';
    }
  }

  close(syncStore = true) {
    this._aiSourceToken++;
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

    if (this.isConvertingToInstallment) {
      const res = this.getInstallmentSchedule();
      if (!res.valid) {
        this.updateInstallmentPreview();
        const previewEl = this.querySelector('#modal-installment-preview');
        if (previewEl && !previewEl.classList.contains('is-error')) {
          previewEl.classList.remove('is-valid');
          previewEl.classList.add('is-error');
          previewEl.textContent = `⚠️ ${res.error}`;
        }
        const monthsInput = this.querySelector('#modal-installment-months');
        if (!monthsInput?.value.trim()) monthsInput?.focus();
        else this.querySelector('#modal-installment-first')?.focus();
        return;
      }

      this.dispatchEvent(new CustomEvent('convert-to-installment', {
        bubbles: true,
        composed: true,
        detail: {
          replaceItemId: this.item.id,
          currency,
          country,
          date,
          kind,
          method,
          owner,
          totalPrice: res.totalPrice,
          firstMonthPrice: res.firstMonthPrice,
          monthlyPrice: res.monthlyPrice,
          months: res.months,
          memo: memo.trim()
        }
      }));

      this.close();
      return;
    }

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
