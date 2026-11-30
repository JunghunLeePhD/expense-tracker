import { store } from '../store.js';
import {
  detectMinusCancellationTrigger,
  escapeHtml,
  formatCurrency,
  formatInputElementWithCommas,
  formatNumberWithCommas,
  formatShortId,
  isCancellationItem,
  normalizeSignedPrice,
  parseLinkedItemIds,
  parsePrice,
  serializeLinkedItemIds
} from '../utils/format.js';
import { copyTextToClipboard } from '../utils/csv.js';
import { formatDateWithWeekday, stepIsoDate } from '../utils/date.js';
import {
  computeDefaultInstallmentSplit,
  computeInstallmentSchedule,
  recalculateFirstMonthFromMonthly,
  recalculateMonthlyFromFirstMonth
} from '../utils/installment.js';
import {
  formatCurrencyOptionLabel,
  populateSelectElement,
  renderInstallmentStep2SummaryHtml,
  renderLinkedItemChipsHtml,
  selectOptionValue,
  stepCyclicOption,
  syncCurrencySymbolBadge,
  syncWeekdayBadgeElement,
  updateInstallmentPreviewElement,
  updatePriceEvaluationBadge
} from '../utils/form-helpers.js';

/**
 * <expense-modal>
 * Unified edit dialog mirroring <expense-add>'s manual entry layout and two-step installment conversion.
 * Subscribes autonomously to the reactive store for options and edit target.
 */
export class ExpenseModal extends HTMLElement {
  constructor() {
    super();
    this.item = null;
    this.allItems = [];
    this.options = { countries: [], currencies: [], kinds: [], methods: [], owners: [] };
    this.step = 1; // 1 | 2
    this.isConvertingToInstallment = false;
    this.isCancellation = false;
    this.linkedItemIds = [];
    this.isConfirmingSave = false;
    this._pendingSavePayload = null;
    this._lastStep2TotalPrice = null;
    this._idCopyFeedbackTimer = null;
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="modal-backdrop" data-action="close"></div>
      <div class="modal-dialog modal-add-dialog modal-edit-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-edit-title">
        <!-- Step 1 Header -->
        <div class="modal-header" id="modal-header-step1">
          <div class="modal-title-group">
            <h3 class="modal-title" id="modal-edit-title">📋 지출 상세보기</h3>
            <button
              type="button"
              class="btn-copy-id modal-id-copy"
              id="modal-btn-copy-id"
              data-action="copy-id"
              data-copy-value=""
              style="display: none;"
              title="클릭하여 전체 ID 복사"
              aria-label="항목 ID 전체 복사"
            >
              <span class="id-prefix" aria-hidden="true">#</span><span class="id-text" id="modal-item-short-id"></span>
              <svg class="copy-id-icon copy-icon-default" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" stroke-width="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"></path>
              </svg>
              <svg class="copy-id-icon copy-icon-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true">
                <polyline points="20 6 9 17 4 12" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"></polyline>
              </svg>
            </button>
          </div>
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

                <div class="form-group add-meta-field full-width add-linked-field" id="modal-linked-field">
                  <div class="linked-field-header">
                    <label for="modal-linked-id-input" id="modal-linked-label">🔗 연결된 항목 ID (선택)</label>
                    <button type="button" class="btn-cancellation-quick" id="modal-btn-create-cancellation" style="display: none;" title="이 항목과 연결된 취소/환급 항목을 새로 추가합니다" aria-label="취소 항목 추가"><svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg></button>
                  </div>
                  <div class="linked-id-input-row">
                    <input type="text" id="modal-linked-id-input" placeholder="연결할 취소/관련 항목 ID 입력 후 Enter (여러 개 가능)" autocomplete="off" />
                    <button type="button" class="btn-add-linked-id" id="modal-btn-add-linked-id" title="입력한 항목 ID 연결" aria-label="항목 ID 연결">+</button>
                  </div>
                  <div class="linked-items-chip-list" id="modal-linked-items-chips"></div>
                </div>

                <div class="form-group add-meta-field full-width modal-reverse-linked-field" id="modal-reverse-linked-field" style="display: none;">
                  <label id="modal-reverse-linked-label">🔗 이 항목을 참조하는 연결 내역</label>
                  <div class="linked-items-chip-list" id="modal-reverse-linked-chips"></div>
                </div>
              </div>
            </div>
          </form>
        </div>

        <!-- Step 1 Footer -->
        <div class="modal-footer add-step1-footer" id="modal-step1-footer">
          <div class="add-footer-switches">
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

            <button
              type="button"
              class="installment-switch-control cancellation-switch-control"
              id="modal-btn-toggle-cancellation"
              role="switch"
              aria-checked="false"
              aria-pressed="false"
              title="켜면 취소(-) 항목으로 전환합니다."
            >
              <span class="installment-switch-pill" aria-hidden="true">
                <span class="installment-switch-thumb"></span>
              </span>
              <span class="installment-switch-label">↩️ 취소</span>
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

        <!-- Edit Confirmation Overlay -->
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
      store.subscribe('items', (items) => {
        this.allItems = Array.isArray(items) ? items : [];
        if (this.classList.contains('open')) {
          this.renderLinkedItemChips();
          this.renderReverseLinkedItems();
        }
      }),
      store.subscribe('groupedOptions', (opts) => {
        if (opts) {
          this.options = opts;
          if (this.classList.contains('open')) {
            this.renderDropdowns();
          }
        }
      }),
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
      if (e.target.dataset?.action === 'close') {
        this.close();
        return;
      }
      const copyIdBtn = e.target.closest?.('[data-action="copy-id"]');
      if (copyIdBtn) {
        this.handleCopyId(copyIdBtn);
      }
    });

    this.querySelector('#edit-item-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleSave();
    });

    this.querySelector('#modal-step2-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitInstallment();
    });

    this.querySelector('#modal-btn-step2-back')?.addEventListener('click', () => this.goToStep(1));
    this.querySelector('#modal-btn-confirm-cancel')?.addEventListener('click', () => this.closeSaveConfirmation());
    this.querySelector('#modal-btn-confirm-submit')?.addEventListener('click', () => this.confirmSave());

    this.querySelectorAll('.btn-date-step').forEach((btn) => {
      btn.addEventListener('click', () => this.stepDate(Number(btn.dataset.dateStep) || 0));
    });

    this.querySelectorAll('.btn-owner-step').forEach((btn) => {
      btn.addEventListener('click', () => this.stepOwner(Number(btn.dataset.ownerStep) || 0));
    });

    const ownerInput = this.querySelector('#modal-owner');
    ownerInput?.addEventListener('click', () => this.stepOwner(1));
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
      this.handlePriceInput(modalPriceInput);
    });

    this.querySelector('#modal-currency')?.addEventListener('change', () => {
      this.syncCurrencySymbol();
      this.updatePriceEvalBadge(parsePrice(this.querySelector('#modal-price')?.value || ''));
      this.updateInstallmentPreview();
    });

    this.querySelector('#modal-btn-toggle-installment')?.addEventListener('click', () => {
      this.setConvertMode(!this.isConvertingToInstallment);
    });

    this.querySelector('#modal-btn-toggle-cancellation')?.addEventListener('click', () => {
      this.setCancellationMode(!this.isCancellation);
    });

    this.querySelector('#modal-btn-add-linked-id')?.addEventListener('click', () => {
      this.addLinkedItemIdsFromInput();
    });

    this.querySelector('#modal-linked-id-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.addLinkedItemIdsFromInput();
      }
    });

    this.querySelector('#modal-linked-items-chips')?.addEventListener('click', (e) => {
      const removeBtn = e.target.closest?.('[data-remove-linked-id]');
      if (removeBtn) {
        this.removeLinkedItemId(removeBtn.getAttribute('data-remove-linked-id') || '');
        return;
      }
      const openBtn = e.target.closest?.('[data-open-linked-id]');
      if (openBtn) {
        const id = openBtn.getAttribute('data-open-linked-id') || '';
        if (id) {
          this.dispatchEvent(new CustomEvent('open-linked-item', { bubbles: true, composed: true, detail: { id } }));
        }
      }
    });

    this.querySelector('#modal-reverse-linked-chips')?.addEventListener('click', (e) => {
      const removeBtn = e.target.closest?.('[data-remove-linked-id]');
      if (removeBtn) {
        const sourceId = String(removeBtn.getAttribute('data-remove-linked-id') || '').trim();
        const targetId = String(this.item?.id || '').trim();
        if (sourceId && targetId) {
          this.dispatchEvent(new CustomEvent('unlink-reverse-item', {
            bubbles: true,
            composed: true,
            detail: { sourceId, targetId }
          }));
        }
        return;
      }
      const openBtn = e.target.closest?.('[data-open-linked-id]');
      if (openBtn) {
        const id = openBtn.getAttribute('data-open-linked-id') || '';
        if (id) {
          this.dispatchEvent(new CustomEvent('open-linked-item', { bubbles: true, composed: true, detail: { id } }));
        }
      }
    });

    this.querySelector('#modal-btn-create-cancellation')?.addEventListener('click', () => {
      if (this.item) {
        this.dispatchEvent(new CustomEvent('create-linked-cancellation', {
          bubbles: true,
          composed: true,
          detail: { item: this.item }
        }));
      }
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
    if (this._idCopyFeedbackTimer) {
      clearTimeout(this._idCopyFeedbackTimer);
      this._idCopyFeedbackTimer = null;
    }
    window.removeEventListener('keydown', this._onKeyDown);
    this._unsubs.forEach((unsub) => unsub());
    this._unsubs = [];
  }

  setOptions(groupedOptions) {
    this.options = groupedOptions || { countries: [], currencies: [], kinds: [], methods: [], owners: [] };
    if (this.classList.contains('open')) {
      this.renderDropdowns();
    }
  }

  selectOptionValue(el, rawVal, fallbackList = null) {
    const resolvedFallback = Array.isArray(fallbackList) ? fallbackList : (this.options?.owners || []);
    return selectOptionValue(el, rawVal, resolvedFallback);
  }

  renderDropdowns(selectedValues = null) {
    const currVal = selectedValues ? (selectedValues.currency || selectedValues.country || '') : undefined;
    const currList = this.options.currencies || this.options.countries || [];

    populateSelectElement(this.querySelector('#modal-currency'), currList, currVal, {
      formatLabel: formatCurrencyOptionLabel,
      includeUnlisted: true
    });
    populateSelectElement(this.querySelector('#modal-kind'), this.options.kinds, selectedValues ? selectedValues.kind : undefined, { includeUnlisted: true });
    populateSelectElement(this.querySelector('#modal-method'), this.options.methods, selectedValues ? selectedValues.method : undefined, { includeUnlisted: true });

    const ownerEl = this.querySelector('#modal-owner');
    if (ownerEl && selectedValues) {
      const ownerVal = String(selectedValues.owner || '').trim();
      if (!ownerVal) {
        ownerEl.value = '';
      } else if (!this.selectOptionValue(ownerEl, ownerVal, this.options.owners)) {
        ownerEl.value = ownerVal;
      }
    }

    this.syncCurrencySymbol();
  }

  syncCurrencySymbol() {
    syncCurrencySymbolBadge(
      this.querySelector('#modal-price-currency-symbol'),
      this.querySelector('#modal-currency')?.value || ''
    );
  }

  handlePriceInput(inputEl) {
    if (!inputEl) return;
    if (!this.item?.installment_group) {
      const trigger = detectMinusCancellationTrigger(inputEl.value);
      if (trigger.cleanedValue !== inputEl.value) {
        inputEl.value = trigger.cleanedValue;
      }
      if (trigger.shouldEnableCancellation) {
        if (!this.isCancellation) {
          this.setCancellationMode(true);
        }
      } else if (trigger.shouldDisableCancellation) {
        if (this.isCancellation) {
          this.setCancellationMode(false);
        }
      }
    }
    formatInputElementWithCommas(inputEl);
    this.updatePriceEvalBadge(parsePrice(inputEl.value));
    if (this.isConvertingToInstallment && this.step === 2) {
      this.autofillInstallmentSplit();
    }
  }

  updatePriceEvalBadge(sum) {
    updatePriceEvaluationBadge(
      this.querySelector('#modal-price-eval-badge'),
      sum,
      this.querySelector('#modal-currency')?.value || '',
      { isCancellation: this.isCancellation }
    );
  }

  syncDateWeekdayBadge() {
    syncWeekdayBadgeElement(
      this.querySelector('#modal-date-weekday'),
      this.querySelector('#modal-date')?.value || ''
    );
  }

  stepDate(deltaDays) {
    const dateEl = this.querySelector('#modal-date');
    if (!dateEl || !Number(deltaDays)) return;
    dateEl.value = stepIsoDate(dateEl.value, deltaDays);
    this.syncDateWeekdayBadge();
    this.updateInstallmentPreview();
  }

  stepOwner(delta) {
    const ownerEl = this.querySelector('#modal-owner');
    if (!ownerEl) return;
    const nextVal = stepCyclicOption(ownerEl.value, this.options?.owners, delta);
    if (nextVal !== null) ownerEl.value = nextVal;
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
    if (titleEl) titleEl.textContent = '📋 지출 상세보기';
    this.syncItemIdDisplay(item);
    const cancelBtn = this.querySelector('#modal-step1-footer [data-action="close"]');
    if (cancelBtn) cancelBtn.textContent = '닫기';

    const currVal = item.currency || item.country || '';
    const dateEl = this.querySelector('#modal-date');
    if (dateEl) dateEl.value = item.date || '';
    this.syncDateWeekdayBadge();

    const isCancel = isCancellationItem(item);
    const priceEl = this.querySelector('#modal-price');
    if (priceEl) {
      const displayPrice = isCancel ? Math.abs(Number(item.price) || 0) : (item.price ?? '');
      priceEl.value = formatNumberWithCommas(displayPrice);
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

    const convertWrap = this.querySelector('#modal-installment-convert');
    if (convertWrap) {
      convertWrap.style.display = item.installment_group ? 'none' : 'block';
    }
    const cancelSwitch = this.querySelector('#modal-btn-toggle-cancellation');
    if (cancelSwitch) {
      cancelSwitch.style.display = item.installment_group ? 'none' : 'inline-flex';
    }
    ['#modal-installment-months', '#modal-installment-first', '#modal-installment-monthly'].forEach((sel) => {
      const el = this.querySelector(sel);
      if (el) el.value = '';
    });
    this.allItems = store.getState().items || this.allItems || [];
    this.linkedItemIds = parseLinkedItemIds(item.linked_item_ids);
    const linkedInput = this.querySelector('#modal-linked-id-input');
    if (linkedInput) linkedInput.value = '';
    this.setConvertMode(false);
    this.setCancellationMode(isCancel);
    this.updatePriceEvalBadge(parsePrice(priceEl?.value || ''));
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
    if (summaryEl) {
      summaryEl.innerHTML = renderInstallmentStep2SummaryHtml(data);
    }
  }

  setConvertMode(enabled) {
    this.isConvertingToInstallment = Boolean(enabled) && !!this.item && !this.item.installment_group;
    if (this.isConvertingToInstallment && this.isCancellation) {
      this.setCancellationMode(false);
    }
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
    if (priceLabel && !this.isCancellation) {
      priceLabel.textContent = on ? '총 금액 (Total)' : '금액 (Price)';
    }
    if (saveBtn && !this.isCancellation) {
      saveBtn.classList.toggle('is-next-step', on);
      saveBtn.classList?.remove?.('is-cancellation-submit');
      saveBtn.textContent = on ? '다음 →' : '수정';
    }
  }

  setCancellationMode(enabled) {
    this.isCancellation = Boolean(enabled) && !!this.item && !this.item.installment_group;
    if (this.isCancellation && this.isConvertingToInstallment) {
      this.setConvertMode(false);
    }
    const on = this.isCancellation;
    const btn = this.querySelector('#modal-btn-toggle-cancellation');
    const heroCard = this.querySelector('#modal-pane-manual .add-hero-card');
    const priceLabel = this.querySelector('#modal-price-label');
    const saveBtn = this.querySelector('#modal-btn-save');
    const linkedField = this.querySelector('#modal-linked-field');
    const linkedLabel = this.querySelector('#modal-linked-label');
    const linkedInput = this.querySelector('#modal-linked-id-input');
    const createCancelBtn = this.querySelector('#modal-btn-create-cancellation');

    if (btn) {
      btn.classList?.toggle?.('active', on);
      btn.setAttribute?.('aria-pressed', String(on));
      btn.setAttribute?.('aria-checked', String(on));
      btn.title = on
        ? '취소 항목 ON (금액이 음수(-)로 저장됩니다) · 클릭하여 해제'
        : '켜면 취소(-) 항목으로 전환합니다.';
    }
    heroCard?.classList?.toggle?.('is-cancellation', on);
    if (linkedField) {
      linkedField.style.display = 'flex';
    }
    if (linkedLabel) {
      linkedLabel.textContent = on ? '🔗 연결된 원본 항목 ID (선택)' : '🔗 연결된 항목 ID (선택)';
    }
    if (linkedInput) {
      linkedInput.placeholder = on
        ? '원본 항목 ID 입력 후 Enter (여러 개 가능)'
        : '연결할 취소/관련 항목 ID 입력 후 Enter (여러 개 가능)';
    }
    if (createCancelBtn) {
      createCancelBtn.style.display = (!on && this.item && !this.item.installment_group) ? 'inline-flex' : 'none';
    }
    this.renderLinkedItemChips();
    this.renderReverseLinkedItems();
    if (priceLabel) {
      priceLabel.textContent = on
        ? '취소 금액 (-)'
        : (this.isConvertingToInstallment ? '총 금액 (Total)' : '금액 (Price)');
    }
    if (saveBtn) {
      saveBtn.classList?.toggle?.('is-cancellation-submit', on);
      if (on) {
        saveBtn.classList?.remove?.('is-next-step');
        saveBtn.textContent = '↩️ 취소 수정';
      } else {
        saveBtn.classList?.toggle?.('is-next-step', this.isConvertingToInstallment);
        saveBtn.textContent = this.isConvertingToInstallment ? '다음 →' : '수정';
      }
    }

    this.updatePriceEvalBadge(parsePrice(this.querySelector('#modal-price')?.value || ''));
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
    const firstInput = this.querySelector('#modal-installment-first');
    if (firstInput) {
      const next = recalculateFirstMonthFromMonthly(
        this.querySelector('#modal-price')?.value || '',
        this.querySelector('#modal-installment-months')?.value || '',
        this.querySelector('#modal-installment-monthly')?.value || ''
      );
      if (next !== null) firstInput.value = next;
    }
    this.updateInstallmentPreview();
  }

  recalculateMonthlyFromFirst() {
    const monthlyInput = this.querySelector('#modal-installment-monthly');
    if (monthlyInput) {
      const next = recalculateMonthlyFromFirstMonth(
        this.querySelector('#modal-price')?.value || '',
        this.querySelector('#modal-installment-months')?.value || '',
        this.querySelector('#modal-installment-first')?.value || ''
      );
      if (next !== null) monthlyInput.value = next;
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
      memo: (this.querySelector('#modal-memo')?.value || '').trim(),
      linked_item_ids: serializeLinkedItemIds(this.linkedItemIds)
    };
  }

  setLinkedItemIds(ids) {
    this.linkedItemIds = parseLinkedItemIds(ids);
    this.renderLinkedItemChips();
  }

  addLinkedItemIdsFromInput() {
    const inputEl = this.querySelector('#modal-linked-id-input');
    const raw = inputEl?.value || '';
    const newIds = parseLinkedItemIds(raw).filter((id) => id !== this.item?.id);
    if (newIds.length === 0) return;
    this.linkedItemIds = parseLinkedItemIds([...this.linkedItemIds, ...newIds]);
    if (inputEl) inputEl.value = '';
    this.renderLinkedItemChips();
  }

  removeLinkedItemId(id) {
    const target = String(id || '').trim();
    if (!target) return;
    this.linkedItemIds = this.linkedItemIds.filter((itemId) => itemId !== target);
    this.renderLinkedItemChips();
  }

  renderLinkedItemChips() {
    const container = this.querySelector('#modal-linked-items-chips');
    if (!container) return;
    container.innerHTML = renderLinkedItemChipsHtml(this.linkedItemIds, this.allItems, {
      removable: true,
      clickable: true,
      emptyText: this.isCancellation
        ? '연결된 항목 없음 (독립 입금/환급인 경우 비워두세요)'
        : '연결된 항목 없음 (취소/관련 항목 ID를 입력해 연결할 수 있습니다)'
    });
  }

  renderReverseLinkedItems() {
    const fieldEl = this.querySelector('#modal-reverse-linked-field');
    const labelEl = this.querySelector('#modal-reverse-linked-label');
    const container = this.querySelector('#modal-reverse-linked-chips');
    if (!fieldEl || !container) return;

    if (!this.item?.id) {
      fieldEl.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    const targetId = String(this.item.id).trim();
    const directLinkedSet = new Set(this.linkedItemIds);
    const reverseIds = (this.allItems || [])
      .filter((candidate) => (
        candidate?.id &&
        candidate.id !== targetId &&
        !directLinkedSet.has(candidate.id) &&
        parseLinkedItemIds(candidate.linked_item_ids).includes(targetId)
      ))
      .map((candidate) => candidate.id);

    if (reverseIds.length === 0) {
      fieldEl.style.display = 'none';
      container.innerHTML = '';
      return;
    }

    if (labelEl) {
      labelEl.textContent = this.isCancellation ? '🔗 이 취소 항목을 연결한 내역' : '↩️ 이 항목에 연결된 내역';
    }
    fieldEl.style.display = 'flex';
    container.innerHTML = renderLinkedItemChipsHtml(reverseIds, this.allItems, {
      removable: true,
      clickable: true
    });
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
    updateInstallmentPreviewElement(this.querySelector('#modal-installment-preview'), {
      currency: this.querySelector('#modal-currency')?.value || '',
      totalRaw: (this.querySelector('#modal-price')?.value || '').trim(),
      monthsRaw: (this.querySelector('#modal-installment-months')?.value || '').trim(),
      firstRaw: (this.querySelector('#modal-installment-first')?.value || '').trim(),
      monthlyRaw: (this.querySelector('#modal-installment-monthly')?.value || '').trim(),
      startDate: this.querySelector('#modal-date')?.value || '',
      memo: (this.querySelector('#modal-memo')?.value || '').trim()
    });
  }

  escape(str) {
    return escapeHtml(str);
  }

  syncItemIdDisplay(item) {
    if (this._idCopyFeedbackTimer) {
      clearTimeout(this._idCopyFeedbackTimer);
      this._idCopyFeedbackTimer = null;
    }
    const copyBtn = this.querySelector('#modal-btn-copy-id');
    const shortIdEl = this.querySelector('#modal-item-short-id');
    const fullId = String(item?.id || '').trim();
    const shortId = formatShortId(fullId, 4);

    if (copyBtn) {
      copyBtn.classList?.remove?.('is-copied');
      if (shortId) {
        if (copyBtn.dataset) copyBtn.dataset.copyValue = fullId;
        copyBtn.title = `클릭하여 전체 ID 복사 (${fullId})`;
        copyBtn.setAttribute?.('aria-label', `항목 ID ${shortId} 전체 복사`);
        copyBtn.style.display = 'inline-flex';
      } else {
        if (copyBtn.dataset) copyBtn.dataset.copyValue = '';
        copyBtn.title = '클릭하여 전체 ID 복사';
        copyBtn.setAttribute?.('aria-label', '항목 ID 전체 복사');
        copyBtn.style.display = 'none';
      }
    }
    if (shortIdEl) {
      shortIdEl.textContent = shortId;
    }
  }

  async handleCopyId(buttonEl = null) {
    const btn = buttonEl || this.querySelector('#modal-btn-copy-id');
    const fullId = String(this.item?.id || btn?.dataset?.copyValue || '').trim();
    if (!fullId) return;

    const success = await copyTextToClipboard(fullId);
    if (success && btn) {
      if (this._idCopyFeedbackTimer) clearTimeout(this._idCopyFeedbackTimer);
      btn.classList?.add?.('is-copied');
      this._idCopyFeedbackTimer = setTimeout(() => {
        btn.classList?.remove?.('is-copied');
        this._idCopyFeedbackTimer = null;
      }, 1100);
    }

    this.dispatchEvent(new CustomEvent('id-copied', {
      bubbles: true,
      composed: true,
      detail: { value: fullId, shortId: formatShortId(fullId, 4), success, item: this.item }
    }));
  }

  close(syncStore = true) {
    if (this._idCopyFeedbackTimer) {
      clearTimeout(this._idCopyFeedbackTimer);
      this._idCopyFeedbackTimer = null;
    }
    this.closeSaveConfirmation();
    this.classList.remove('open');
    if (syncStore && store.getState().editItem) {
      store.closeEditModal();
    }
  }

  renderConfirmationSummaryHtml(actionType, payload) {
    const curr = payload.currency || payload.country || '';
    const amount = actionType === 'convert-to-installment' ? payload.totalPrice : parsePrice(payload.price);
    const subParts = actionType === 'convert-to-installment'
      ? [`${payload.months}개월 할부`, payload.kind, payload.method, payload.owner]
      : [payload.kind, payload.method, payload.owner];
    const memoLine = payload.memo ? `<div class="confirm-summary-memo">${this.escape(payload.memo)}</div>` : '';
    return `
      <div class="confirm-summary-main">${this.escape(formatDateWithWeekday(payload.date))} · ${this.escape(formatCurrency(amount, curr))}</div>
      <div class="confirm-summary-sub">${subParts.map((v) => this.escape(v)).join(' · ')}</div>
      ${memoLine}
    `;
  }

  openSaveConfirmation(actionType, payload) {
    const confirmOverlay = this.querySelector('#modal-edit-confirm');
    const summaryEl = this.querySelector('#modal-confirm-summary');
    const titleEl = this.querySelector('#modal-confirm-title');
    const descEl = this.querySelector('#modal-confirm-desc');
    const submitBtn = this.querySelector('#modal-btn-confirm-submit');

    this._pendingSavePayload = { actionType, payload };
    this.isConfirmingSave = true;

    const isInstallment = actionType === 'convert-to-installment';
    if (titleEl) titleEl.textContent = isInstallment ? '💳 할부로 전환하여 저장할까요?' : '수정사항을 저장할까요?';
    if (descEl) descEl.textContent = isInstallment ? '기존 단일 내역이 할부 내역으로 대체됩니다.' : '입력한 내용으로 내역을 수정합니다.';
    if (submitBtn) submitBtn.textContent = isInstallment ? '할부 저장 확인' : '수정 확인';
    if (summaryEl) summaryEl.innerHTML = this.renderConfirmationSummaryHtml(actionType, payload);

    if (confirmOverlay) confirmOverlay.style.display = 'flex';
    submitBtn?.focus?.();
  }

  closeSaveConfirmation() {
    this.isConfirmingSave = false;
    this._pendingSavePayload = null;
    const confirmOverlay = this.querySelector('#modal-edit-confirm');
    if (confirmOverlay) confirmOverlay.style.display = 'none';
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

    this.addLinkedItemIdsFromInput();

    const data = this.validateStep1();
    if (!data) return;

    if (this.isConvertingToInstallment) {
      this.goToStep(2);
      return;
    }

    const rawPrice = parsePrice(data.price);
    const isCancellation = Boolean(this.isCancellation || rawPrice < 0);
    const signedPrice = normalizeSignedPrice(rawPrice, isCancellation);

    this.openSaveConfirmation('save-item', {
      id: this.item.id,
      currency: data.currency,
      country: data.country,
      date: data.date,
      kind: data.kind,
      method: data.method,
      owner: data.owner,
      price: signedPrice,
      memo: data.memo,
      is_cancellation: isCancellation,
      linked_item_ids: serializeLinkedItemIds(this.linkedItemIds)
    });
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

    this.openSaveConfirmation('convert-to-installment', {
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
    });
  }
}

customElements.define('expense-modal', ExpenseModal);
