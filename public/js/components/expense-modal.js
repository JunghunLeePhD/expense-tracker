import { store } from '../store.js';
import {
  api,
  parsePrice,
  formatCurrency,
  getCurrencySymbol,
  formatNumberWithCommas,
  formatInputElementWithCommas,
  computeDefaultInstallmentSplit,
  computeInstallmentSchedule,
  getTodayLocalDate,
  getKoreanWeekday,
  getWeekdayIndex,
  formatDateWithWeekday
} from '../api.js';

/**
 * <expense-modal>
 * Unified edit dialog mirroring <expense-add>'s manual entry layout and two-step installment conversion.
 * Subscribes autonomously to the reactive store for options and edit target.
 */
export class ExpenseModal extends HTMLElement {
  constructor() {
    super();
    this.item = null;
    this.options = { countries: [], currencies: [], kinds: [], methods: [], owners: [] };
    this.step = 1; // 1 | 2
    this.isConvertingToInstallment = false;
    this.isConfirmingSave = false;
    this._pendingSavePayload = null;
    this._lastStep2TotalPrice = null;
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="modal-backdrop" data-action="close"></div>
      <div class="modal-dialog modal-add-dialog modal-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-edit-title">
        <!-- Step 1 Header -->
        <div class="modal-header" id="modal-header-step1">
          <h3 class="modal-title" id="modal-edit-title">📋 지출 상세보기</h3>
          <button type="button" class="btn-close" data-action="close" id="btn-modal-close-x" aria-label="Close">&times;</button>
        </div>

        <!-- Step 2 Header -->
        <div class="modal-header" id="modal-header-step2" style="display: none;">
          <div class="add-step2-title-wrap">
            <span class="add-step-badge">2/2 단계</span>
            <h3 class="modal-title" id="modal-step2-title">💳 할부 상세 설정</h3>
          </div>
          <button type="button" class="btn-close" data-action="close" id="btn-modal-step2-close-x" aria-label="Close">&times;</button>
        </div>

        <!-- Step 1: Manual Edit Form -->
        <div class="tab-pane active" id="modal-pane-manual">
          <form class="modal-body" id="edit-item-form">
            <div class="add-dialog-scroll add-manual-scroll">
              <div class="modal-installment-banner" id="modal-installment-banner" style="display: none;"></div>

              <!-- Hero Amount & Currency Card -->
              <section class="add-hero-card" aria-label="금액 및 통화 수정">
                <div class="add-hero-top">
                  <div class="add-hero-label-wrap">
                    <span class="add-hero-dot" aria-hidden="true"></span>
                    <label class="add-hero-label" for="modal-price" id="modal-price-label">금액 (Price)</label>
                    <span class="add-price-eval-badge" id="modal-price-eval-badge" style="display: none;"></span>
                  </div>
                  <div class="add-currency-pill">
                    <label class="add-currency-cap" for="modal-currency">통화</label>
                    <select id="modal-currency" name="currency" class="add-currency-select" aria-label="통화 (Currency)" required></select>
                  </div>
                </div>
                <div class="add-hero-amount-wrap">
                  <span class="add-price-currency-symbol" id="modal-price-currency-symbol" style="display: none;" aria-hidden="true"></span>
                  <input
                    type="text"
                    id="modal-price"
                    name="price"
                    class="add-hero-price-input"
                    placeholder="금액 입력 (예: 15,000 또는 10 20)"
                    inputmode="decimal"
                    autocomplete="off"
                    required
                  />
                </div>
              </section>

              <!-- Categorized Expense Details Grid -->
              <div class="add-meta-grid">
                <div class="form-group add-meta-field">
                  <label for="modal-date" class="add-date-label"><span>📅 날짜</span><span class="date-weekday-badge" id="modal-date-weekday" style="display: none;"></span></label>
                  <div class="add-date-stepper">
                    <button
                      type="button"
                      class="btn-date-step btn-date-step-prev"
                      id="modal-btn-date-prev"
                      data-date-step="-1"
                      aria-label="이전 날짜 (하루 전)"
                      title="이전 날짜 (-1일)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>
                    </button>
                    <input type="date" id="modal-date" name="date" value="" required />
                    <button
                      type="button"
                      class="btn-date-step btn-date-step-next"
                      id="modal-btn-date-next"
                      data-date-step="1"
                      aria-label="다음 날짜 (하루 후)"
                      title="다음 날짜 (+1일)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </button>
                  </div>
                </div>

                <div class="form-group add-meta-field">
                  <label for="modal-kind">🏷️ 분류</label>
                  <select id="modal-kind" name="kind" required></select>
                </div>

                <div class="form-group add-meta-field">
                  <label for="modal-method">💳 결제수단</label>
                  <select id="modal-method" name="method" required></select>
                </div>

                <div class="form-group add-meta-field">
                  <label for="modal-owner">👤 소유자</label>
                  <div class="add-owner-stepper">
                    <button
                      type="button"
                      class="btn-owner-step btn-owner-step-prev"
                      id="modal-btn-owner-prev"
                      data-owner-step="-1"
                      aria-label="이전 소유자"
                      title="이전 소유자"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>
                    </button>
                    <input
                      type="text"
                      id="modal-owner"
                      name="owner"
                      class="add-owner-input"
                      value=""
                      placeholder="선택하세요"
                      readonly
                      required
                    />
                    <button
                      type="button"
                      class="btn-owner-step btn-owner-step-next"
                      id="modal-btn-owner-next"
                      data-owner-step="1"
                      aria-label="다음 소유자"
                      title="다음 소유자"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </button>
                  </div>
                </div>

                <div class="form-group add-meta-field full-width add-memo-field">
                  <label for="modal-memo">📝 메모</label>
                  <input type="text" id="modal-memo" name="memo" placeholder="어디서 무엇을 지출했나요? (선택)" />
                </div>
              </div>
            </div>
          </form>
        </div>

        <!-- Step 1 Footer -->
        <div class="modal-footer add-step1-footer" id="modal-step1-footer">
          <div id="modal-installment-convert">
            <button
              type="button"
              class="installment-switch-control"
              id="modal-btn-toggle-installment"
              role="switch"
              aria-checked="false"
              aria-pressed="false"
              title="켜면 다음 단계에서 이 결제를 할부로 전환합니다."
            >
              <span class="installment-switch-pill" aria-hidden="true">
                <span class="installment-switch-thumb"></span>
              </span>
              <span class="installment-switch-label">💳 할부</span>
            </button>
          </div>

          <div class="add-footer-actions">
            <button type="button" class="btn btn-secondary" data-action="close">닫기</button>
            <button type="submit" form="edit-item-form" class="btn btn-primary" id="modal-btn-save">수정</button>
          </div>
        </div>

        <!-- Step 2: Installment Conversion Configuration View -->
        <form class="modal-body" id="modal-step2-form" style="display: none;">
          <div class="add-dialog-scroll">
            <div class="add-step2-summary" id="modal-step2-summary"></div>

            <div class="installment-panel add-step2-panel" id="modal-installment-panel">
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

          <div class="modal-footer add-step2-footer">
            <button type="button" class="btn btn-secondary" id="modal-btn-step2-back">← 이전</button>
            <button type="submit" class="btn btn-primary" id="modal-btn-step2-submit">💳 할부로 저장</button>
          </div>
        </form>

        <!-- Edit Confirmation Overlay (Double-check before applying modifications) -->
        <div class="modal-edit-confirm" id="modal-edit-confirm" style="display: none;" role="alertdialog" aria-modal="true" aria-labelledby="modal-confirm-title">
          <div class="modal-confirm-card">
            <div class="modal-confirm-icon" aria-hidden="true">✏️</div>
            <h4 class="modal-confirm-title" id="modal-confirm-title">수정사항을 저장할까요?</h4>
            <p class="modal-confirm-desc" id="modal-confirm-desc">입력한 내용으로 내역을 수정합니다.</p>
            <div class="modal-confirm-summary" id="modal-confirm-summary"></div>
            <div class="modal-confirm-actions">
              <button type="button" class="btn btn-secondary" id="modal-btn-confirm-cancel">돌아가기</button>
              <button type="button" class="btn btn-primary" id="modal-btn-confirm-submit">수정 확인</button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindEvents();

    this._unsubs.push(
      store.subscribe('groupedOptions', (opts) => {
        if (opts) {
          this.options = opts;
          if (this.classList.contains('open')) {
            this.renderDropdowns();
          }
        }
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
  }

  bindEvents() {
    this.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'close') {
        this.close();
      }
    });

    const form = this.querySelector('#edit-item-form');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleSave();
    });

    const step2Form = this.querySelector('#modal-step2-form');
    step2Form?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitInstallment();
    });

    this.querySelector('#modal-btn-step2-back')?.addEventListener('click', () => {
      this.goToStep(1);
    });

    this.querySelector('#modal-btn-confirm-cancel')?.addEventListener('click', () => {
      this.closeSaveConfirmation();
    });

    this.querySelector('#modal-btn-confirm-submit')?.addEventListener('click', () => {
      this.confirmSave();
    });

    this.querySelectorAll('.btn-date-step').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.dateStep) || 0;
        this.stepDate(delta);
      });
    });

    this.querySelectorAll('.btn-owner-step').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.dataset.ownerStep) || 0;
        this.stepOwner(delta);
      });
    });

    const ownerInput = this.querySelector('#modal-owner');
    ownerInput?.addEventListener('click', () => {
      this.stepOwner(1);
    });
    ownerInput?.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        this.stepOwner(-1);
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        this.stepOwner(1);
      }
    });

    const modalPriceInput = this.querySelector('#modal-price');
    modalPriceInput?.addEventListener('input', () => {
      formatInputElementWithCommas(modalPriceInput);
      this.updatePriceEvalBadge(parsePrice(modalPriceInput.value));
      if (this.isConvertingToInstallment && this.step === 2) {
        this.autofillInstallmentSplit();
      }
    });

    this.querySelector('#modal-currency')?.addEventListener('change', () => {
      this.syncCurrencySymbol();
      this.updatePriceEvalBadge(parsePrice(this.querySelector('#modal-price')?.value || ''));
      this.updateInstallmentPreview();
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

    const modalDateInput = this.querySelector('#modal-date');
    ['input', 'change'].forEach((evt) => {
      modalDateInput?.addEventListener(evt, () => {
        this.syncDateWeekdayBadge();
        this.updateInstallmentPreview();
      });
    });
    this.querySelector('#modal-memo')?.addEventListener('input', () => this.updateInstallmentPreview());

    // Close on Escape and submit on Ctrl/Cmd+Enter while open
    this._onKeyDown = (e) => {
      if (!this.classList.contains('open')) return;
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        if (this.isConfirmingSave) {
          e.stopPropagation();
          this.closeSaveConfirmation();
          return;
        }
        this.close();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        if (this.isConfirmingSave) {
          this.confirmSave();
          return;
        }
        if (this.step === 2) {
          this.submitInstallment();
        } else {
          this.handleSave();
        }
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
    this.options = groupedOptions || { countries: [], currencies: [], kinds: [], methods: [], owners: [] };
    if (this.classList.contains('open')) {
      this.renderDropdowns();
    }
  }

  selectOptionValue(el, rawVal, fallbackList = null) {
    if (!el || !rawVal) return false;
    const target = String(rawVal).trim();
    if (!target) return false;
    const lower = target.toLowerCase();

    if ('options' in el) {
      const options = Array.from(el.options || []);
      const exact = options.find((opt) => opt.value === target);
      if (exact) {
        el.value = exact.value;
        return true;
      }
      const ci = options.find((opt) => opt.value.toLowerCase() === lower);
      if (ci) {
        el.value = ci.value;
        return true;
      }
      return false;
    }

    const list = Array.isArray(fallbackList) ? fallbackList : (this.options?.owners || []);
    const exactItem = list.find((opt) => opt === target);
    if (exactItem !== undefined) {
      el.value = exactItem;
      return true;
    }
    const ciItem = list.find((opt) => String(opt).toLowerCase() === lower);
    if (ciItem !== undefined) {
      el.value = ciItem;
      return true;
    }
    return false;
  }

  renderDropdowns(selectedValues = null) {
    const populateSelect = (sel, list, currentVal, formatLabel = (v) => v) => {
      const el = this.querySelector(sel);
      if (!el) return;
      const items = Array.isArray(list) ? [...list] : [];
      const val = currentVal !== undefined ? String(currentVal || '') : (el.value || '');
      if (val && !items.some((opt) => opt === val || String(opt).toLowerCase() === val.toLowerCase())) {
        items.push(val);
      }
      el.innerHTML = [
        '<option value="">선택하세요</option>',
        ...items.map((opt) => `<option value="${this.escape(opt)}">${this.escape(formatLabel(opt))}</option>`)
      ].join('');
      if (val) {
        this.selectOptionValue(el, val);
      } else {
        el.value = '';
      }
    };

    const currVal = selectedValues ? (selectedValues.currency || selectedValues.country || '') : undefined;
    const currList = this.options.currencies || this.options.countries || [];
    populateSelect('#modal-currency', currList, currVal, (opt) => {
      const sym = getCurrencySymbol(opt).trim();
      if (sym && sym.toLowerCase() !== String(opt).trim().toLowerCase()) {
        return `${sym} ${opt}`;
      }
      return opt;
    });
    populateSelect('#modal-kind', this.options.kinds, selectedValues ? selectedValues.kind : undefined);
    populateSelect('#modal-method', this.options.methods, selectedValues ? selectedValues.method : undefined);

    const ownerEl = this.querySelector('#modal-owner');
    if (ownerEl) {
      if (selectedValues) {
        const ownerVal = String(selectedValues.owner || '').trim();
        if (!ownerVal) {
          ownerEl.value = '';
        } else if (!this.selectOptionValue(ownerEl, ownerVal, this.options.owners)) {
          ownerEl.value = ownerVal;
        }
      }
    }

    this.syncCurrencySymbol();
  }

  syncCurrencySymbol() {
    const symbolEl = this.querySelector('#modal-price-currency-symbol');
    if (!symbolEl) return;
    const curr = this.querySelector('#modal-currency')?.value || '';
    const sym = getCurrencySymbol(curr).trim();
    if (sym) {
      symbolEl.textContent = sym;
      symbolEl.style.display = 'inline-flex';
    } else {
      symbolEl.textContent = '';
      symbolEl.style.display = 'none';
    }
  }

  updatePriceEvalBadge(sum) {
    const badge = this.querySelector('#modal-price-eval-badge');
    if (!badge) return;
    const numeric = Number(sum) || 0;
    if (numeric > 0) {
      const curr = this.querySelector('#modal-currency')?.value || '';
      badge.textContent = `= ${formatCurrency(numeric, curr)}`;
      badge.style.display = 'inline-flex';
    } else {
      badge.textContent = '';
      badge.style.display = 'none';
    }
  }

  syncDateWeekdayBadge() {
    const badge = this.querySelector('#modal-date-weekday');
    if (!badge) return;
    const raw = (this.querySelector('#modal-date')?.value || '').trim();
    const label = getKoreanWeekday(raw, { long: true });
    const dayIdx = getWeekdayIndex(raw);
    if (!label) {
      badge.textContent = '';
      badge.style.display = 'none';
      badge.classList?.remove?.('is-sat', 'is-sun');
      return;
    }
    badge.textContent = label;
    badge.style.display = 'inline-flex';
    badge.classList?.toggle?.('is-sat', dayIdx === 6);
    badge.classList?.toggle?.('is-sun', dayIdx === 0);
  }

  stepDate(deltaDays) {
    const dateEl = this.querySelector('#modal-date');
    if (!dateEl) return;
    const step = Number(deltaDays) || 0;
    if (!step) return;

    const raw = (dateEl.value || '').trim();
    let targetDate;
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [y, m, d] = raw.split('-').map(Number);
      targetDate = new Date(y, m - 1, d + step);
    } else {
      const now = new Date();
      targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + step);
    }

    dateEl.value = getTodayLocalDate(targetDate);
    this.syncDateWeekdayBadge();
    this.updateInstallmentPreview();
  }

  stepOwner(delta) {
    const ownerEl = this.querySelector('#modal-owner');
    if (!ownerEl) return;
    const step = Number(delta) || 0;
    if (!step) return;
    const owners = Array.isArray(this.options?.owners) ? this.options.owners : [];
    if (owners.length === 0) return;

    const current = (ownerEl.value || '').trim();
    const lower = current.toLowerCase();
    const idx = current
      ? owners.findIndex((o) => o === current || String(o).toLowerCase() === lower)
      : -1;

    let nextIdx;
    if (idx === -1) {
      nextIdx = step > 0 ? 0 : owners.length - 1;
    } else {
      nextIdx = ((idx + step) % owners.length + owners.length) % owners.length;
    }
    ownerEl.value = owners[nextIdx];
  }

  open(item, groupedOptions) {
    this.item = item;
    if (groupedOptions) {
      this.options = groupedOptions;
    }

    this.closeSaveConfirmation();
    this.step = 1;
    this._lastStep2TotalPrice = null;
    this.renderDropdowns(item);

    const titleEl = this.querySelector('#modal-edit-title');
    if (titleEl) {
      titleEl.textContent = '📋 지출 상세보기';
    }
    const cancelBtn = this.querySelector('#modal-step1-footer [data-action="close"]');
    if (cancelBtn) {
      cancelBtn.textContent = '닫기';
    }

    const currVal = item.currency || item.country || '';
    const dateEl = this.querySelector('#modal-date');
    if (dateEl) dateEl.value = item.date || '';
    this.syncDateWeekdayBadge();

    const priceEl = this.querySelector('#modal-price');
    if (priceEl) {
      priceEl.value = formatNumberWithCommas(item.price ?? '');
      this.updatePriceEvalBadge(parsePrice(priceEl.value));
    }

    const memoEl = this.querySelector('#modal-memo');
    if (memoEl) memoEl.value = item.memo || '';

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
    this.goToStep(1);

    this.classList.add('open');
    if (typeof window === 'undefined' || window.innerWidth > 768) {
      this.querySelector('#modal-price')?.focus?.();
    }
  }

  goToStep(targetStep) {
    const resolvedStep = targetStep === 2 ? 2 : 1;
    this.step = resolvedStep;

    const header1 = this.querySelector('#modal-header-step1');
    const header2 = this.querySelector('#modal-header-step2');
    const manualPane = this.querySelector('#modal-pane-manual');
    const step1Footer = this.querySelector('#modal-step1-footer');
    const step2Form = this.querySelector('#modal-step2-form');
    const monthsInput = this.querySelector('#modal-installment-months');
    const firstInput = this.querySelector('#modal-installment-first');
    const monthlyInput = this.querySelector('#modal-installment-monthly');

    const isStep2 = resolvedStep === 2;
    if (header1) header1.style.display = isStep2 ? 'none' : 'flex';
    if (header2) header2.style.display = isStep2 ? 'flex' : 'none';
    if (manualPane) manualPane.style.display = isStep2 ? 'none' : 'flex';
    if (step1Footer) step1Footer.style.display = isStep2 ? 'none' : 'flex';
    if (step2Form) step2Form.style.display = isStep2 ? 'flex' : 'none';

    if (monthsInput) monthsInput.required = isStep2;
    if (firstInput) firstInput.required = isStep2;
    if (monthlyInput) monthlyInput.required = isStep2;

    if (isStep2) {
      const step1Data = this.getStep1Data();
      this.renderStep2Summary(step1Data);

      const currentTotal = parsePrice(step1Data.price);
      const totalChanged = this._lastStep2TotalPrice !== null && this._lastStep2TotalPrice !== currentTotal;
      this._lastStep2TotalPrice = currentTotal;

      if (monthsInput?.value.trim() && (totalChanged || (!firstInput?.value.trim() && !monthlyInput?.value.trim()))) {
        this.autofillInstallmentSplit();
      } else {
        this.updateInstallmentPreview();
      }

      if (typeof window === 'undefined' || window.innerWidth > 768) {
        monthsInput?.focus?.();
      }
    }
  }

  renderStep2Summary(data) {
    const summaryEl = this.querySelector('#modal-step2-summary');
    if (!summaryEl) return;
    const totalNum = parsePrice(data.price);
    const metaParts = [formatDateWithWeekday(data.date), data.kind, data.method, data.owner].filter(Boolean).map((v) => this.escape(v));
    const memoHtml = data.memo ? `<div class="add-step2-summary-memo">${this.escape(data.memo)}</div>` : '';

    summaryEl.innerHTML = `
      <div class="add-step2-summary-top">
        <span class="add-step2-summary-label">총 결제 금액</span>
        <strong class="add-step2-summary-price">${this.escape(formatCurrency(totalNum, data.currency))}</strong>
      </div>
      <div class="add-step2-summary-meta">${metaParts.join(' · ')}</div>
      ${memoHtml}
    `;
  }

  setConvertMode(enabled) {
    this.isConvertingToInstallment = Boolean(enabled) && !!this.item && !this.item.installment_group;
    const on = this.isConvertingToInstallment;
    const btn = this.querySelector('#modal-btn-toggle-installment');
    const priceLabel = this.querySelector('#modal-price-label');
    const saveBtn = this.querySelector('#modal-btn-save');

    if (btn) {
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-checked', String(on));
      btn.title = on
        ? '할부 전환 ON (다음 단계에서 개월수·월별 금액 설정) · 클릭하여 해제'
        : '켜면 다음 단계에서 이 결제를 할부로 전환합니다.';
    }
    if (priceLabel) priceLabel.textContent = on ? '총 금액 (Total)' : '금액 (Price)';
    if (saveBtn) {
      saveBtn.classList.toggle('is-next-step', on);
      saveBtn.textContent = on ? '다음 →' : '수정';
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

  getStep1Data() {
    const currency = this.querySelector('#modal-currency')?.value || '';
    return {
      currency,
      country: currency,
      date: this.querySelector('#modal-date')?.value || '',
      kind: this.querySelector('#modal-kind')?.value || '',
      method: this.querySelector('#modal-method')?.value || '',
      owner: (this.querySelector('#modal-owner')?.value || '').trim(),
      price: (this.querySelector('#modal-price')?.value || '').trim(),
      memo: (this.querySelector('#modal-memo')?.value || '').trim()
    };
  }

  validateStep1() {
    const form = this.querySelector('#edit-item-form');
    if (form && typeof form.reportValidity === 'function' && !form.reportValidity()) {
      return null;
    }

    const data = this.getStep1Data();
    const firstEmpty = [
      ['#modal-currency', data.currency],
      ['#modal-date', data.date],
      ['#modal-kind', data.kind],
      ['#modal-method', data.method],
      ['#modal-owner', data.owner],
      ['#modal-price', data.price]
    ].find(([, val]) => !val);

    if (firstEmpty) {
      this.querySelector(firstEmpty[0])?.focus?.();
      return null;
    }

    return data;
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
      `<span>1회차 (${formatDateWithWeekday(schedule[0].date)}): <strong>${formatCurrency(firstMonthPrice, currency)}</strong></span>` +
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

  close(syncStore = true) {
    this.closeSaveConfirmation();
    this.classList.remove('open');
    if (syncStore && store.getState().editItem) {
      store.closeEditModal();
    }
  }

  openSaveConfirmation(actionType, payload) {
    const confirmOverlay = this.querySelector('#modal-edit-confirm');
    const summaryEl = this.querySelector('#modal-confirm-summary');
    const titleEl = this.querySelector('#modal-confirm-title');
    const descEl = this.querySelector('#modal-confirm-desc');
    const submitBtn = this.querySelector('#modal-btn-confirm-submit');

    this._pendingSavePayload = { actionType, payload };
    this.isConfirmingSave = true;

    if (actionType === 'convert-to-installment') {
      if (titleEl) titleEl.textContent = '💳 할부로 전환하여 저장할까요?';
      if (descEl) descEl.textContent = '기존 단일 내역이 할부 내역으로 대체됩니다.';
      if (submitBtn) submitBtn.textContent = '할부 저장 확인';
      if (summaryEl) {
        const curr = payload.currency || payload.country || '';
        const memoLine = payload.memo ? `<div class="confirm-summary-memo">${this.escape(payload.memo)}</div>` : '';
        summaryEl.innerHTML = `
          <div class="confirm-summary-main">${this.escape(formatDateWithWeekday(payload.date))} · ${this.escape(formatCurrency(payload.totalPrice, curr))}</div>
          <div class="confirm-summary-sub">${this.escape(String(payload.months))}개월 할부 · ${this.escape(payload.kind)} · ${this.escape(payload.method)} · ${this.escape(payload.owner)}</div>
          ${memoLine}
        `;
      }
    } else {
      if (titleEl) titleEl.textContent = '수정사항을 저장할까요?';
      if (descEl) descEl.textContent = '입력한 내용으로 내역을 수정합니다.';
      if (submitBtn) submitBtn.textContent = '수정 확인';
      if (summaryEl) {
        const curr = payload.currency || payload.country || '';
        const memoLine = payload.memo ? `<div class="confirm-summary-memo">${this.escape(payload.memo)}</div>` : '';
        summaryEl.innerHTML = `
          <div class="confirm-summary-main">${this.escape(formatDateWithWeekday(payload.date))} · ${this.escape(formatCurrency(parsePrice(payload.price), curr))}</div>
          <div class="confirm-summary-sub">${this.escape(payload.kind)} · ${this.escape(payload.method)} · ${this.escape(payload.owner)}</div>
          ${memoLine}
        `;
      }
    }

    if (confirmOverlay) {
      confirmOverlay.style.display = 'flex';
    }
    submitBtn?.focus?.();
  }

  closeSaveConfirmation() {
    this.isConfirmingSave = false;
    this._pendingSavePayload = null;
    const confirmOverlay = this.querySelector('#modal-edit-confirm');
    if (confirmOverlay) {
      confirmOverlay.style.display = 'none';
    }
  }

  confirmSave() {
    if (!this._pendingSavePayload) return;
    const { actionType, payload } = this._pendingSavePayload;
    this.closeSaveConfirmation();

    this.dispatchEvent(new CustomEvent(actionType, {
      bubbles: true,
      composed: true,
      detail: payload
    }));

    this.close();
  }

  handleSave() {
    if (!this.item) return;

    if (this.step === 2 && this.isConvertingToInstallment) {
      return this.submitInstallment();
    }

    const data = this.validateStep1();
    if (!data) return;

    if (this.isConvertingToInstallment) {
      this.goToStep(2);
      return;
    }

    const payload = {
      id: this.item.id,
      currency: data.currency,
      country: data.country,
      date: data.date,
      kind: data.kind,
      method: data.method,
      owner: data.owner,
      price: data.price,
      memo: data.memo
    };

    this.openSaveConfirmation('save-item', payload);
  }

  submitInstallment() {
    if (!this.item || !this.isConvertingToInstallment) return;

    const data = this.getStep1Data();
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
      if (!monthsInput?.value.trim()) monthsInput?.focus?.();
      else this.querySelector('#modal-installment-first')?.focus?.();
      return;
    }

    const payload = {
      replaceItemId: this.item.id,
      currency: data.currency,
      country: data.country,
      date: data.date,
      kind: data.kind,
      method: data.method,
      owner: data.owner,
      totalPrice: res.totalPrice,
      firstMonthPrice: res.firstMonthPrice,
      monthlyPrice: res.monthlyPrice,
      months: res.months,
      memo: data.memo
    };

    this.openSaveConfirmation('convert-to-installment', payload);
  }
}

customElements.define('expense-modal', ExpenseModal);
