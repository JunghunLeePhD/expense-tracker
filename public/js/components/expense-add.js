import { api } from '../api.js';
import { store } from '../store.js';
import {
  detectMinusCancellationTrigger,
  escapeHtml,
  formatCurrency,
  formatFileSize,
  formatInputElementWithCommas,
  formatNumberWithCommas,
  getCurrencySymbol,
  normalizeSignedPrice,
  parseLinkedItemIds,
  parsePrice,
  serializeLinkedItemIds
} from '../utils/format.js';
import {
  formatDateWithWeekday,
  getTodayLocalDate,
  stepIsoDate
} from '../utils/date.js';
import {
  computeDefaultInstallmentSplit,
  computeInstallmentSchedule,
  recalculateFirstMonthFromMonthly,
  recalculateMonthlyFromFirstMonth
} from '../utils/installment.js';
import {
  bindFileDropzone,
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

const LATEST_MANUAL_INPUT_STORAGE_KEY = 'expense_latest_manual_input';
const LATEST_MANUAL_INPUT_TTL_MS = 60 * 60 * 1000; // 1 hour

/**
 * <expense-add>
 * Unified modal dialog for creating new expense items across all devices.
 * Step 1 tabs: manual, image (Gemini AI), text (Gemini AI) + shared installment switch.
 * Step 2: dedicated installment configuration view inside the same fixed-size dialog.
 */
export class ExpenseAdd extends HTMLElement {
  constructor() {
    super();
    this.options = { countries: [], currencies: [], kinds: [], methods: [], owners: [] };
    this.existingItems = [];
    this.activeTab = 'manual'; // 'manual' | 'image' | 'text'
    this.step = 1; // 1 | 2
    this.isSubmitting = false;
    this.isInstallment = false;
    this.isCancellation = false;
    this.linkedItemIds = [];
    this.isAiPrefilled = false;
    this.pendingInstallmentMonths = '';
    this._lastStep2TotalPrice = null;
    this.selectedImageFile = null;
    this.selectedTextFile = null;
    this.previewObjectUrl = null;
    this.isAnalyzing = false;
    this._analyzeToken = 0;
    this._latestManualInput = this.loadLatestManualInput();
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="modal-backdrop" data-action="close"></div>
      <div class="modal-dialog modal-add-dialog" role="dialog" aria-modal="true" aria-labelledby="add-modal-tabs-label">
        <!-- Step 1 Header -->
        <div class="modal-header" id="add-header-step1">
          <div class="modal-tabs" id="add-modal-tabs-label" role="tablist">
            <button type="button" class="btn-modal-tab active" data-add-tab="manual" role="tab" aria-selected="true" aria-label="직접 입력" title="직접 입력"><span class="tab-icon" aria-hidden="true">✏️</span><span class="tab-text">직접 입력</span></button>
            <button type="button" class="btn-modal-tab" data-add-tab="image" role="tab" aria-selected="false" aria-label="이미지에서 추출" title="이미지에서 추출"><span class="tab-icon" aria-hidden="true">🖼️</span><span class="tab-text">이미지에서 추출</span></button>
            <button type="button" class="btn-modal-tab" data-add-tab="text" role="tab" aria-selected="false" aria-label="텍스트에서 추출" title="텍스트에서 추출"><span class="tab-icon" aria-hidden="true">📄</span><span class="tab-text">텍스트에서 추출</span></button>
          </div>
        </div>

        <!-- Step 2 Header -->
        <div class="modal-header" id="add-header-step2" style="display: none;">
          <div class="add-step2-title-wrap">
            <span class="add-step-badge">2/2 단계</span>
            <h3 class="modal-title" id="add-step2-title">💳 할부 상세 설정</h3>
          </div>
          <button type="button" class="btn-close" data-action="close" id="btn-add-step2-close-x" aria-label="Close">&times;</button>
        </div>

        <!-- Step 1, Tab 1 (Default): Manual Expense Entry -->
        <div class="tab-pane active" id="add-pane-manual">
          <form class="modal-body" id="add-form">
            <div class="add-dialog-scroll add-manual-scroll">
              <!-- Hero Amount & Currency Card -->
              <section class="add-hero-card" aria-label="금액 및 통화 입력">
                <div class="add-hero-top">
                  <div class="add-hero-label-wrap">
                    <span class="add-hero-dot" aria-hidden="true"></span>
                    <label class="add-hero-label" for="add-price" id="add-price-label">금액 (Price)</label>
                    <span class="add-price-eval-badge" id="add-price-eval-badge" style="display: none;"></span>
                  </div>
                  <div class="add-currency-pill">
                    <label class="add-currency-cap" for="add-currency">통화</label>
                    <select id="add-currency" name="currency" class="add-currency-select" aria-label="통화 (Currency)" required></select>
                  </div>
                </div>
                <div class="add-hero-amount-wrap">
                  <span class="add-price-currency-symbol" id="add-price-currency-symbol" style="display: none;" aria-hidden="true"></span>
                  <input
                    type="text"
                    id="add-price"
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
                  <label for="add-date" class="add-date-label"><span>📅 날짜</span><span class="date-weekday-badge" id="add-date-weekday" style="display: none;"></span></label>
                  <div class="add-date-stepper">
                    <button
                      type="button"
                      class="btn-date-step btn-date-step-prev"
                      id="btn-date-prev"
                      data-date-step="-1"
                      aria-label="이전 날짜 (하루 전)"
                      title="이전 날짜 (-1일)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>
                    </button>
                    <input type="date" id="add-date" name="date" value="" required />
                    <button
                      type="button"
                      class="btn-date-step btn-date-step-next"
                      id="btn-date-next"
                      data-date-step="1"
                      aria-label="다음 날짜 (하루 후)"
                      title="다음 날짜 (+1일)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </button>
                  </div>
                </div>

                <div class="form-group add-meta-field">
                  <label for="add-kind">🏷️ 분류</label>
                  <select id="add-kind" name="kind" required></select>
                </div>

                <div class="form-group add-meta-field">
                  <label for="add-method">💳 결제수단</label>
                  <select id="add-method" name="method" required></select>
                </div>

                <div class="form-group add-meta-field">
                  <label for="add-owner">👤 소유자</label>
                  <div class="add-owner-stepper">
                    <button
                      type="button"
                      class="btn-owner-step btn-owner-step-prev"
                      id="btn-owner-prev"
                      data-owner-step="-1"
                      aria-label="이전 소유자"
                      title="이전 소유자"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>
                    </button>
                    <input
                      type="text"
                      id="add-owner"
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
                      id="btn-owner-next"
                      data-owner-step="1"
                      aria-label="다음 소유자"
                      title="다음 소유자"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>
                    </button>
                  </div>
                </div>

                <div class="form-group add-meta-field full-width add-memo-field">
                  <label for="add-memo">📝 메모</label>
                  <input type="text" id="add-memo" name="memo" placeholder="어디서 무엇을 지출했나요? (선택)" />
                </div>

                <div class="form-group add-meta-field full-width add-linked-field" id="add-linked-field">
                  <label for="add-linked-id-input" id="add-linked-label">🔗 연결된 항목 ID</label>
                  <div class="linked-id-input-row">
                    <input type="text" id="add-linked-id-input" placeholder="연결할 취소/관련 항목 ID 입력 후 Enter (여러 개 가능)" autocomplete="off" />
                    <button type="button" class="btn-add-linked-id" id="btn-add-linked-id" title="입력한 항목 ID 연결" aria-label="항목 ID 연결">+</button>
                  </div>
                  <div class="linked-items-chip-list" id="add-linked-items-chips"></div>
                </div>
              </div>
            </div>
          </form>
        </div>

        <!-- Step 1, Tabs 2 & 3: Gemini AI Extraction -->
        <div class="modal-body" id="add-ai-section" style="display: none;">
          <div class="add-dialog-scroll">
            <div class="ai-key-warning" id="ai-key-warning" style="display: none;">
              <span>⚠️ Gemini API Key가 설정되지 않았습니다. 먼저 설정에서 API Key를 등록해 주세요.</span>
              <button type="button" class="btn btn-secondary btn-sm" id="btn-go-ai-settings">⚙️ AI 설정 열기</button>
            </div>

            <!-- Tab 2: Image Drag & Drop Extraction -->
            <div class="tab-pane" id="add-pane-image" style="display: none;">
              <div class="migration-dropzone ai-image-dropzone" id="ai-image-dropzone">
                <input type="file" id="ai-image-input" accept="image/*" class="dropzone-hidden-input" />
                <div class="dropzone-content" id="ai-image-prompt">
                  <div class="dropzone-icon">🖼️</div>
                  <h4 class="dropzone-title">영수증·카드명세표 이미지를 끌어다 놓으세요</h4>
                  <p class="dropzone-subtitle">
                    이미지를 드롭하거나 <span class="dropzone-browse-link">파일 선택</span>을 클릭하세요 (붙여넣기 Ctrl+V 지원)
                  </p>
                  <div class="dropzone-badge-list">
                    <span class="badge-tag">JPG / PNG / WEBP / HEIC</span>
                  </div>
                </div>

                <div class="ai-image-preview-wrap" id="ai-image-preview" style="display: none;">
                  <img id="ai-image-preview-thumb" class="ai-image-preview-thumb" alt="선택된 이미지 미리보기" />
                  <div class="dropzone-file-preview">
                    <div class="preview-file-icon">🖼️</div>
                    <div class="preview-file-info">
                      <div class="preview-file-name" id="ai-image-name"></div>
                      <div class="preview-file-meta">
                        <span class="preview-file-size" id="ai-image-size"></span>
                        <span class="preview-file-type">이미지 파일</span>
                      </div>
                    </div>
                    <button type="button" class="btn-remove-preview" id="btn-ai-remove-image" title="이미지 제거">&times;</button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Tab 3: Text File / Direct Text Extraction -->
            <div class="tab-pane" id="add-pane-text" style="display: none;">
              <div class="migration-dropzone ai-text-dropzone" id="ai-text-dropzone">
                <input type="file" id="ai-text-file-input" accept=".txt,.csv,.md,.log,.json,.eml,text/*" class="dropzone-hidden-input" />
                <div class="dropzone-content" id="ai-text-prompt">
                  <div class="dropzone-icon">📄</div>
                  <h4 class="dropzone-title">텍스트 파일을 끌어다 놓으세요</h4>
                  <p class="dropzone-subtitle">
                    <code>.txt</code>, <code>.csv</code> 파일을 드롭하거나 <span class="dropzone-browse-link">파일 선택</span>을 클릭하세요
                  </p>
                </div>
                <div class="dropzone-file-preview ai-text-file-pill" id="ai-text-file-pill" style="display: none;">
                  <div class="preview-file-icon">📄</div>
                  <div class="preview-file-info">
                    <div class="preview-file-name" id="ai-text-file-name"></div>
                    <div class="preview-file-meta">
                      <span class="preview-file-size" id="ai-text-file-size"></span>
                      <span class="preview-file-type">텍스트 파일</span>
                    </div>
                  </div>
                  <button type="button" class="btn-remove-preview" id="btn-ai-remove-text-file" title="파일 제거">&times;</button>
                </div>
              </div>

              <div class="ai-text-input-group">
                <label class="ai-field-label" for="ai-text-input">또는 결제 문자·명세 내역 직접 입력</label>
                <textarea
                  id="ai-text-input"
                  class="ai-textarea"
                  rows="6"
                  wrap="soft"
                  placeholder="텍스트 파일(.txt)을 업로드하거나 카드 결제 문자·명세서 내용을 직접 붙여넣으세요..."
                ></textarea>
              </div>
            </div>

            <div id="ai-analyze-progress" class="migration-progress" style="display: none;">
              <div class="progress-bar-fill"></div>
            </div>
            <div id="ai-modal-status" class="migration-status"></div>
          </div>
        </div>

        <!-- Step 1 Unified Footer -->
        <div class="modal-footer add-step1-footer" id="add-step1-footer">
          <div class="add-footer-switches">
            <button
              type="button"
              class="installment-switch-control"
              id="btn-toggle-installment"
              role="switch"
              aria-checked="false"
              aria-pressed="false"
              title="켜면 다음 단계에서 할부 개월수와 월별 금액을 설정합니다."
            >
              <span class="installment-switch-pill" aria-hidden="true">
                <span class="installment-switch-thumb"></span>
              </span>
              <span class="installment-switch-label">💳 할부</span>
            </button>

            <button
              type="button"
              class="installment-switch-control cancellation-switch-control"
              id="btn-toggle-cancellation"
              role="switch"
              aria-checked="false"
              aria-pressed="false"
              title="켜면 기존 지출을 상쇄하는 취소(-) 항목으로 등록합니다."
            >
              <span class="installment-switch-pill" aria-hidden="true">
                <span class="installment-switch-thumb"></span>
              </span>
              <span class="installment-switch-label">↩️ 취소</span>
            </button>
          </div>

          <div class="add-footer-actions">
            <button type="button" class="btn btn-secondary" data-action="close" id="btn-add-cancel">닫기</button>
            <button type="submit" form="add-form" class="btn btn-primary" id="btn-add">추가</button>
            <button type="button" class="btn btn-primary" id="btn-ai-submit" style="display: none;">✨ 이미지에서 추출</button>
          </div>
        </div>

        <!-- Step 2: Dedicated Installment Configuration View -->
        <form class="modal-body" id="add-step2-form" style="display: none;">
          <div class="add-dialog-scroll">
            <div class="add-step2-summary" id="add-step2-summary"></div>

            <div class="installment-panel add-step2-panel" id="installment-panel">
              <div class="installment-inputs-row">
                <div class="installment-field">
                  <label class="installment-label" for="add-installment-months">개월수 (2~120)</label>
                  <input type="number" id="add-installment-months" min="2" max="120" step="1" placeholder="예: 3" />
                </div>
                <div class="installment-field installment-first-field">
                  <label class="installment-label" for="add-installment-first">첫 달 금액 (1회차)</label>
                  <input type="text" id="add-installment-first" inputmode="decimal" placeholder="자동 계산 / 수정 가능" />
                </div>
                <div class="installment-field installment-monthly-field">
                  <label class="installment-label" for="add-installment-monthly">나머지 달 금액 (2회차~)</label>
                  <input type="text" id="add-installment-monthly" inputmode="decimal" placeholder="자동 계산 / 수정 가능" />
                </div>
              </div>
              <div class="installment-preview" id="installment-preview">
                개월수를 입력하면 월 평균(내림)으로 자동 계산되며, 첫 달이 나머지 금액을 흡수합니다.
              </div>
            </div>
          </div>

          <div class="modal-footer add-step2-footer">
            <button type="button" class="btn btn-secondary" id="btn-add-step2-back">← 이전</button>
            <button type="submit" class="btn btn-primary" id="btn-add-step2-submit">💳 할부 등록</button>
          </div>
        </form>
      </div>
    `;

    this.bindEvents();

    this._unsubs.push(
      store.subscribe('groupedOptions', (grouped) => {
        if (grouped) {
          this.options = grouped;
          this.renderDropdowns();
        }
      }),
      store.subscribe('items', (items) => {
        this.existingItems = items || [];
      }),
      store.subscribe('isAddModalOpen', (isOpen) => {
        if (isOpen) {
          this.open(false);
        } else {
          this.close(false);
        }
      })
    );
  }

  disconnectedCallback() {
    this.revokePreviewUrl();
    if (this._onPaste) {
      window.removeEventListener('paste', this._onPaste);
      this._onPaste = null;
    }
    this._unsubs.forEach((unsub) => unsub());
    this._unsubs = [];
  }

  bindDropzone(dropzoneEl, fileInputEl, removeBtnEl, onFile, onRemove) {
    bindFileDropzone(dropzoneEl, fileInputEl, {
      removeBtnEl,
      isDisabled: () => this.isAnalyzing,
      onFile,
      onRemove
    });
  }

  bindEvents() {
    this.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'close') {
        this.close();
        return;
      }
      const tabBtn = e.target.closest('[data-add-tab]');
      if (tabBtn && !this.isAnalyzing && !this.isSubmitting) {
        this.switchTab(tabBtn.dataset.addTab);
      }
    });

    this.querySelector('#add-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitItem();
    });

    this.querySelector('#add-step2-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.submitInstallment();
    });

    this.querySelector('#btn-add-step2-back')?.addEventListener('click', () => {
      if (!this.isSubmitting) this.goToStep(1);
    });

    this.querySelectorAll('.btn-date-step').forEach((btn) => {
      btn.addEventListener('click', () => this.stepDate(Number(btn.dataset.dateStep) || 0));
    });

    this.querySelectorAll('.btn-owner-step').forEach((btn) => {
      btn.addEventListener('click', () => this.stepOwner(Number(btn.dataset.ownerStep) || 0));
    });

    const ownerInput = this.querySelector('#add-owner');
    if (ownerInput && String(ownerInput.tagName || '').toUpperCase() !== 'SELECT') {
      ownerInput.addEventListener('click', () => this.stepOwner(1));
      ownerInput.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          this.stepOwner(-1);
        } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          this.stepOwner(1);
        }
      });
    }

    this.querySelector('#btn-toggle-installment')?.addEventListener('click', () => {
      if (!this.isAnalyzing && !this.isSubmitting) {
        this.setInstallmentMode(!this.isInstallment);
      }
    });

    this.querySelector('#btn-toggle-cancellation')?.addEventListener('click', () => {
      if (!this.isAnalyzing && !this.isSubmitting) {
        this.setCancellationMode(!this.isCancellation);
      }
    });

    this.querySelector('#btn-add-linked-id')?.addEventListener('click', () => {
      this.addLinkedItemIdsFromInput();
    });

    this.querySelector('#add-linked-id-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.addLinkedItemIdsFromInput();
      }
    });

    this.querySelector('#add-linked-items-chips')?.addEventListener('click', (e) => {
      const removeBtn = e.target.closest?.('[data-remove-linked-id]');
      if (removeBtn) {
        this.removeLinkedItemId(removeBtn.getAttribute('data-remove-linked-id') || '');
      }
    });

    this.querySelector('#btn-go-ai-settings')?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('open-ai-settings', { bubbles: true, composed: true }));
    });

    this.querySelector('#btn-ai-submit')?.addEventListener('click', () => this.handleAiSubmit());

    const priceInput = this.querySelector('#add-price');
    priceInput?.addEventListener('input', (e) => {
      this.handlePriceInput(e.target);
    });

    const firstInput = this.querySelector('#add-installment-first');
    firstInput?.addEventListener('input', (e) => {
      formatInputElementWithCommas(e.target);
      this.recalculateMonthlyFromFirst();
    });

    const monthlyInput = this.querySelector('#add-installment-monthly');
    monthlyInput?.addEventListener('input', (e) => {
      formatInputElementWithCommas(e.target);
      this.recalculateFirstFromMonthly();
    });

    this.querySelector('#add-currency')?.addEventListener('change', () => {
      this.syncCurrencySymbol();
      this.updatePriceEvalBadge(parsePrice(this.querySelector('#add-price')?.value || ''));
    });

    this.querySelector('#add-installment-months')?.addEventListener('input', (e) => {
      this.pendingInstallmentMonths = e.target?.value?.trim() || '';
      this.autofillEvenMonthly();
    });

    const addDateInput = this.querySelector('#add-date');
    ['input', 'change'].forEach((evt) => {
      addDateInput?.addEventListener(evt, () => {
        this.syncDateWeekdayBadge();
        this.updateInstallmentPreview();
      });
    });

    this.bindDropzone(
      this.querySelector('#ai-image-dropzone'),
      this.querySelector('#ai-image-input'),
      this.querySelector('#btn-ai-remove-image'),
      (file) => this.handleImageSelected(file),
      () => this.clearSelectedImage()
    );

    this.bindDropzone(
      this.querySelector('#ai-text-dropzone'),
      this.querySelector('#ai-text-file-input'),
      this.querySelector('#btn-ai-remove-text-file'),
      (file) => this.handleTextFileSelected(file),
      () => this.clearSelectedTextFile()
    );

    this._onPaste = (e) => {
      if (!this.classList.contains('open') || this.step !== 1 || this.activeTab !== 'image' || this.isAnalyzing) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            this.handleImageSelected(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', this._onPaste);
  }

  setOptions(groupedOptions) {
    this.options = groupedOptions;
    this.renderDropdowns();
  }

  setExistingItems(items) {
    this.existingItems = items || [];
  }

  renderDropdowns() {
    const currList = this.options.currencies || this.options.countries || [];
    populateSelectElement(this.querySelector('#add-currency'), currList, undefined, { formatLabel: formatCurrencyOptionLabel });
    populateSelectElement(this.querySelector('#add-kind'), this.options.kinds);
    populateSelectElement(this.querySelector('#add-method'), this.options.methods);
    populateSelectElement(this.querySelector('#add-owner'), this.options.owners);

    if (this.classList.contains('open') && !this.isAiPrefilled) {
      const latest = this.loadLatestManualInput();
      if (latest) {
        [
          ['#add-currency', 'currency'],
          ['#add-kind', 'kind'],
          ['#add-method', 'method'],
          ['#add-owner', 'owner']
        ].forEach(([sel, key]) => {
          const el = this.querySelector(sel);
          if (el && !el.value && latest[key]) {
            this.selectOptionValue(el, latest[key]);
          }
        });
      }
      this.applyDefaultOptions({ onlyIfEmpty: true });
    }
    this.syncCurrencySymbol();
  }

  applyDefaultOptions({ onlyIfEmpty = false } = {}) {
    const opts = this.options || {};
    const defaults = [
      ['#add-currency', (opts.currencies || opts.countries || [])[0]],
      ['#add-kind', (opts.kinds || [])[0]],
      ['#add-method', (opts.methods || [])[0]],
      ['#add-owner', (opts.owners || [])[0]]
    ];
    defaults.forEach(([sel, firstVal]) => {
      if (!firstVal) return;
      const el = this.querySelector(sel);
      if (!el) return;
      if (onlyIfEmpty && el.value) return;
      this.selectOptionValue(el, firstVal);
    });
    this.syncCurrencySymbol();
  }

  resetForm() {
    [
      '#add-currency',
      '#add-kind',
      '#add-method',
      '#add-owner',
      '#add-price',
      '#add-memo',
      '#add-installment-months',
      '#add-installment-first',
      '#add-installment-monthly'
    ].forEach((sel) => {
      const el = this.querySelector(sel);
      if (el) el.value = '';
    });

    const dateEl = this.querySelector('#add-date');
    if (dateEl) {
      dateEl.value = getTodayLocalDate();
    }

    this.applyDefaultOptions();

    this.pendingInstallmentMonths = '';
    this._lastStep2TotalPrice = null;
    this.step = 1;
    this.syncCurrencySymbol();
    this.syncDateWeekdayBadge();
    this.updatePriceEvalBadge(0);
    this.linkedItemIds = [];
    const linkedInput = this.querySelector('#add-linked-id-input');
    if (linkedInput) linkedInput.value = '';
    this.renderLinkedItemChips();
    this.setInstallmentMode(false);
    this.setCancellationMode(false);
    this.isAiPrefilled = false;

    this.clearSelectedImage();
    this.clearSelectedTextFile();
    const textArea = this.querySelector('#ai-text-input');
    if (textArea) textArea.value = '';
    const warnEl = this.querySelector('#ai-key-warning');
    if (warnEl) warnEl.style.display = 'none';
    this.setStatus('', '');
    this.setAnalyzingState(false);
    this.setSubmittingState(false);
  }

  clearLatestManualInput() {
    this._latestManualInput = null;
    if (typeof localStorage !== 'undefined') {
      try { localStorage.removeItem(LATEST_MANUAL_INPUT_STORAGE_KEY); } catch (_) {}
    }
  }

  loadLatestManualInput(now = Date.now()) {
    let parsed = null;
    if (typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(LATEST_MANUAL_INPUT_STORAGE_KEY);
        if (raw) parsed = JSON.parse(raw);
      } catch (_) {
        parsed = null;
      }
    } else {
      parsed = this._latestManualInput || null;
    }

    if (!parsed || typeof parsed !== 'object') return null;

    const savedAt = Number(parsed.savedAt);
    const currentNow = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    if (!Number.isFinite(savedAt) || savedAt <= 0 || (currentNow - savedAt) >= LATEST_MANUAL_INPUT_TTL_MS) {
      this.clearLatestManualInput();
      return null;
    }

    const normalized = {
      currency: String(parsed.currency || ''),
      date: String(parsed.date || ''),
      kind: String(parsed.kind || ''),
      method: String(parsed.method || ''),
      owner: String(parsed.owner || ''),
      savedAt
    };
    this._latestManualInput = normalized;
    return normalized;
  }

  saveLatestManualInput(data, now = Date.now()) {
    if (!data || typeof data !== 'object') return;
    const savedAt = Number.isFinite(Number(now)) ? Number(now) : Date.now();
    const payload = {
      currency: String(data.currency || '').trim(),
      date: String(data.date || '').trim(),
      kind: String(data.kind || '').trim(),
      method: String(data.method || '').trim(),
      owner: String(data.owner || '').trim(),
      savedAt
    };
    this._latestManualInput = payload;
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(LATEST_MANUAL_INPUT_STORAGE_KEY, JSON.stringify(payload));
      } catch (_) {}
    }
  }

  applyLatestManualInput(now = Date.now()) {
    const latest = this.loadLatestManualInput(now);
    if (!latest) return false;

    if (latest.currency) this.selectOptionValue(this.querySelector('#add-currency'), latest.currency);
    if (latest.kind) this.selectOptionValue(this.querySelector('#add-kind'), latest.kind);
    if (latest.method) this.selectOptionValue(this.querySelector('#add-method'), latest.method);
    if (latest.owner) this.selectOptionValue(this.querySelector('#add-owner'), latest.owner);

    const dateEl = this.querySelector('#add-date');
    if (dateEl && latest.date && /^\d{4}-\d{2}-\d{2}$/.test(latest.date)) {
      dateEl.value = latest.date;
    }

    this.syncCurrencySymbol();
    this.syncDateWeekdayBadge();
    return true;
  }

  open(syncStore = true, initialTab = 'manual') {
    this._analyzeToken++;
    this.resetForm();
    this.applyLatestManualInput();
    this.goToStep(1);
    this.switchTab(initialTab);
    this.classList.add('open');

    if (syncStore && !store.getState().isAddModalOpen) {
      store.openAddModal();
    }
    if (this.activeTab === 'manual' && (typeof window === 'undefined' || window.innerWidth > 768)) {
      this.querySelector('#add-price')?.focus?.();
    }
  }

  openForCancellation(sourceItem = null) {
    this.open(true, 'manual');
    const sourceIsCancellation = Boolean(
      sourceItem && (sourceItem.is_cancellation || Number(sourceItem.price) < 0)
    );
    this.setCancellationMode(!sourceIsCancellation);

    if (!sourceItem) return;

    const curr = sourceItem.currency || sourceItem.country || '';
    if (curr) {
      selectOptionValue(this.querySelector('#add-currency'), curr, this.options.currencies);
    }
    if (sourceItem.kind) {
      selectOptionValue(this.querySelector('#add-kind'), sourceItem.kind, this.options.kinds);
    }
    if (sourceItem.method) {
      selectOptionValue(this.querySelector('#add-method'), sourceItem.method, this.options.methods);
    }
    if (sourceItem.owner) {
      selectOptionValue(this.querySelector('#add-owner'), sourceItem.owner, this.options.owners);
    }

    const absPrice = Math.abs(Number(sourceItem.price) || 0);
    const priceInput = this.querySelector('#add-price');
    if (priceInput) {
      priceInput.value = absPrice > 0 ? formatNumberWithCommas(String(absPrice)) : '';
    }

    const memoInput = this.querySelector('#add-memo');
    if (memoInput) {
      const baseMemo = String(sourceItem.memo || '').trim();
      memoInput.value = sourceIsCancellation
        ? baseMemo.replace(/\s*취소$/, '').trim()
        : (baseMemo ? `${baseMemo} 취소` : '');
    }

    if (sourceItem.id) {
      this.setLinkedItemIds([sourceItem.id]);
    }

    this.syncCurrencySymbol();
    this.syncDateWeekdayBadge();
    this.updatePriceEvalBadge(absPrice);
  }

  close(syncStore = true) {
    this._analyzeToken++;
    this.setAnalyzingState(false);
    this.setSubmittingState(false);
    this.classList.remove('open');

    if (syncStore && store.getState().isAddModalOpen) {
      store.closeAddModal();
    }
  }

  goToStep(targetStep) {
    const resolvedStep = targetStep === 2 ? 2 : 1;
    this.step = resolvedStep;

    const header1 = this.querySelector('#add-header-step1');
    const header2 = this.querySelector('#add-header-step2');
    const manualPane = this.querySelector('#add-pane-manual');
    const aiSection = this.querySelector('#add-ai-section');
    const step1Footer = this.querySelector('#add-step1-footer');
    const step2Form = this.querySelector('#add-step2-form');
    const monthsInput = this.querySelector('#add-installment-months');
    const firstInput = this.querySelector('#add-installment-first');
    const monthlyInput = this.querySelector('#add-installment-monthly');

    const isStep2 = resolvedStep === 2;
    if (header1) header1.style.display = isStep2 ? 'none' : 'flex';
    if (header2) header2.style.display = isStep2 ? 'flex' : 'none';
    if (step1Footer) step1Footer.style.display = isStep2 ? 'none' : 'flex';
    if (step2Form) step2Form.style.display = isStep2 ? 'flex' : 'none';

    if (monthsInput) monthsInput.required = isStep2;
    if (firstInput) firstInput.required = isStep2;
    if (monthlyInput) monthlyInput.required = isStep2;

    if (isStep2) {
      if (manualPane) manualPane.style.display = 'none';
      if (aiSection) aiSection.style.display = 'none';

      const step1Data = this.getStep1Data();
      this.renderStep2Summary(step1Data);

      if (monthsInput && !monthsInput.value.trim() && this.pendingInstallmentMonths) {
        monthsInput.value = this.pendingInstallmentMonths;
      }

      const currentTotal = parsePrice(step1Data.price);
      const totalChanged = this._lastStep2TotalPrice !== null && this._lastStep2TotalPrice !== currentTotal;
      this._lastStep2TotalPrice = currentTotal;

      if (monthsInput?.value.trim() && (totalChanged || (!firstInput?.value.trim() && !monthlyInput?.value.trim()))) {
        this.autofillEvenMonthly();
      } else {
        this.updateInstallmentPreview();
      }

      if (typeof window === 'undefined' || window.innerWidth > 768) {
        monthsInput?.focus?.();
      }
    } else {
      this.switchTab(this.activeTab);
    }
  }

  switchTab(tabName) {
    const resolved = tabName === 'image' || tabName === 'text' ? tabName : 'manual';
    this.activeTab = resolved;

    if (this.step !== 1) {
      this.step = 1;
      const header1 = this.querySelector('#add-header-step1');
      const header2 = this.querySelector('#add-header-step2');
      const step2Form = this.querySelector('#add-step2-form');
      if (header1) header1.style.display = 'flex';
      if (header2) header2.style.display = 'none';
      if (step2Form) step2Form.style.display = 'none';
    }

    this.querySelectorAll('[data-add-tab]').forEach((btn) => {
      const isMatch = btn.dataset.addTab === resolved;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', String(isMatch));
    });

    const manualPane = this.querySelector('#add-pane-manual');
    const aiSection = this.querySelector('#add-ai-section');
    const imgPane = this.querySelector('#add-pane-image');
    const textPane = this.querySelector('#add-pane-text');
    const step1Footer = this.querySelector('#add-step1-footer');
    const manualSubmitBtn = this.querySelector('#btn-add');

    if (step1Footer) step1Footer.style.display = 'flex';
    if (manualPane) {
      manualPane.classList.toggle('active', resolved === 'manual');
      manualPane.style.display = resolved === 'manual' ? 'flex' : 'none';
    }
    if (aiSection) aiSection.style.display = resolved === 'manual' ? 'none' : 'flex';
    if (imgPane) {
      imgPane.classList.toggle('active', resolved === 'image');
      imgPane.style.display = resolved === 'image' ? 'flex' : 'none';
    }
    if (textPane) {
      textPane.classList.toggle('active', resolved === 'text');
      textPane.style.display = resolved === 'text' ? 'flex' : 'none';
    }
    if (manualSubmitBtn) manualSubmitBtn.style.display = resolved === 'manual' ? '' : 'none';

    const aiSubmitBtn = this.querySelector('#btn-ai-submit');
    if (aiSubmitBtn) {
      aiSubmitBtn.style.display = resolved === 'manual' ? 'none' : '';
      if (!this.isAnalyzing) {
        aiSubmitBtn.textContent = resolved === 'text' ? '✨ 텍스트에서 추출' : '✨ 이미지에서 추출';
      }
    }

    this.setStatus('', '');

    if (resolved !== 'manual') {
      this.refreshSettingsStatus();
      if (resolved === 'text' && (typeof window === 'undefined' || window.innerWidth > 768)) {
        setTimeout(() => this.querySelector('#ai-text-input')?.focus?.(), 30);
      }
    }
  }

  syncDateWeekdayBadge() {
    syncWeekdayBadgeElement(
      this.querySelector('#add-date-weekday'),
      this.querySelector('#add-date')?.value || ''
    );
  }

  stepDate(deltaDays) {
    const dateEl = this.querySelector('#add-date');
    if (!dateEl || !Number(deltaDays)) return;
    dateEl.value = stepIsoDate(dateEl.value, deltaDays);
    this.syncDateWeekdayBadge();
    this.updateInstallmentPreview();
  }

  stepOwner(delta) {
    const ownerEl = this.querySelector('#add-owner');
    if (!ownerEl) return;
    const nextVal = stepCyclicOption(ownerEl.value, this.options?.owners, delta);
    if (nextVal !== null) ownerEl.value = nextVal;
  }

  setInstallmentMode(enabled) {
    this.isInstallment = Boolean(enabled);
    if (this.isInstallment && this.isCancellation) {
      this.setCancellationMode(false);
    }
    const installmentSwitch = this.querySelector('#btn-toggle-installment');
    const priceLabel = this.querySelector('#add-price-label');
    const priceInput = this.querySelector('#add-price');
    const submitBtn = this.querySelector('#btn-add');

    if (installmentSwitch) {
      installmentSwitch.classList.toggle('active', this.isInstallment);
      installmentSwitch.setAttribute('aria-pressed', String(this.isInstallment));
      installmentSwitch.setAttribute('aria-checked', String(this.isInstallment));
      installmentSwitch.title = this.isInstallment
        ? '할부 ON (2단계에서 개월수·월별 금액 설정) · 클릭하여 해제'
        : '켜면 다음 단계에서 할부 개월수와 월별 금액을 설정합니다.';
    }

    if (priceLabel && !this.isCancellation) {
      priceLabel.textContent = this.isInstallment ? '총 금액 (Total)' : '금액 (Price)';
    }
    if (priceInput && !this.isCancellation) {
      priceInput.placeholder = this.isInstallment
        ? '총 할부 금액 (예: 100,000)'
        : '금액 입력 (예: 15,000 또는 10 20)';
    }
    if (submitBtn && !this.isSubmitting && !this.isCancellation) {
      submitBtn.classList.toggle('is-next-step', this.isInstallment);
      submitBtn.classList.remove('is-cancellation-submit');
      submitBtn.textContent = this.isInstallment ? '다음 →' : '추가';
    }
  }

  setCancellationMode(enabled) {
    this.isCancellation = Boolean(enabled);
    if (this.isCancellation && this.isInstallment) {
      this.setInstallmentMode(false);
    }
    const cancellationSwitch = this.querySelector('#btn-toggle-cancellation');
    const heroCard = this.querySelector('#add-pane-manual .add-hero-card');
    const priceLabel = this.querySelector('#add-price-label');
    const priceInput = this.querySelector('#add-price');
    const submitBtn = this.querySelector('#btn-add');
    const linkedField = this.querySelector('#add-linked-field');
    const linkedLabel = this.querySelector('#add-linked-label');
    const linkedInput = this.querySelector('#add-linked-id-input');

    if (cancellationSwitch) {
      cancellationSwitch.classList?.toggle?.('active', this.isCancellation);
      cancellationSwitch.setAttribute?.('aria-pressed', String(this.isCancellation));
      cancellationSwitch.setAttribute?.('aria-checked', String(this.isCancellation));
      cancellationSwitch.title = this.isCancellation
        ? '취소 항목 ON (금액이 음수(-)로 기록됩니다) · 클릭하여 해제'
        : '켜면 기존 지출을 상쇄하는 취소(-) 항목으로 등록합니다.';
    }

    heroCard?.classList?.toggle?.('is-cancellation', this.isCancellation);
    if (linkedField) {
      linkedField.style.display = 'flex';
    }
    if (linkedLabel) {
      linkedLabel.textContent = this.isCancellation ? '🔗 연결된 원본 항목 ID' : '🔗 연결된 항목 ID';
    }
    if (linkedInput) {
      linkedInput.placeholder = this.isCancellation
        ? '원본 항목 ID 입력 후 Enter (여러 개 가능)'
        : '연결할 취소/관련 항목 ID 입력 후 Enter (여러 개 가능)';
    }
    this.renderLinkedItemChips();

    if (priceLabel) {
      priceLabel.textContent = this.isCancellation
        ? '취소 금액 (-)'
        : (this.isInstallment ? '총 금액 (Total)' : '금액 (Price)');
    }
    if (priceInput) {
      priceInput.placeholder = this.isCancellation
        ? '취소 금액 입력 (예: 15,000)'
        : (this.isInstallment ? '총 할부 금액 (예: 100,000)' : '금액 입력 (예: 15,000 또는 10 20)');
    }
    if (submitBtn && !this.isSubmitting) {
      submitBtn.classList?.toggle?.('is-cancellation-submit', this.isCancellation);
      if (this.isCancellation) {
        submitBtn.classList?.remove?.('is-next-step');
        submitBtn.textContent = '↩️ 취소 등록';
      } else {
        submitBtn.classList?.toggle?.('is-next-step', this.isInstallment);
        submitBtn.textContent = this.isInstallment ? '다음 →' : '추가';
      }
    }

    this.updatePriceEvalBadge(parsePrice(priceInput?.value || ''));
  }

  getStep1Data() {
    const currency = this.querySelector('#add-currency')?.value || '';
    return {
      currency,
      country: currency,
      date: this.querySelector('#add-date')?.value || '',
      kind: this.querySelector('#add-kind')?.value || '',
      method: this.querySelector('#add-method')?.value || '',
      owner: this.querySelector('#add-owner')?.value || '',
      price: (this.querySelector('#add-price')?.value || '').trim(),
      memo: (this.querySelector('#add-memo')?.value || '').trim(),
      is_cancellation: this.isCancellation,
      linked_item_ids: serializeLinkedItemIds(this.linkedItemIds)
    };
  }

  setLinkedItemIds(ids) {
    this.linkedItemIds = parseLinkedItemIds(ids);
    this.renderLinkedItemChips();
  }

  addLinkedItemIdsFromInput() {
    const inputEl = this.querySelector('#add-linked-id-input');
    const raw = inputEl?.value || '';
    const newIds = parseLinkedItemIds(raw);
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
    const container = this.querySelector('#add-linked-items-chips');
    if (!container) return;
    container.innerHTML = renderLinkedItemChipsHtml(this.linkedItemIds, this.existingItems, {
      removable: true,
      clickable: false,
      emptyText: ''
    });
  }

  renderStep2Summary(data) {
    const summaryEl = this.querySelector('#add-step2-summary');
    if (summaryEl) {
      summaryEl.innerHTML = renderInstallmentStep2SummaryHtml(data);
    }
  }

  autofillEvenMonthly() {
    const totalRaw = this.querySelector('#add-price')?.value || '';
    const monthsRaw = this.querySelector('#add-installment-months')?.value || '';
    const firstInput = this.querySelector('#add-installment-first');
    const monthlyInput = this.querySelector('#add-installment-monthly');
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
    const firstInput = this.querySelector('#add-installment-first');
    if (firstInput) {
      const next = recalculateFirstMonthFromMonthly(
        this.querySelector('#add-price')?.value || '',
        this.querySelector('#add-installment-months')?.value || '',
        this.querySelector('#add-installment-monthly')?.value || ''
      );
      if (next !== null) firstInput.value = next;
    }
    this.updateInstallmentPreview();
  }

  recalculateMonthlyFromFirst() {
    const monthlyInput = this.querySelector('#add-installment-monthly');
    if (monthlyInput) {
      const next = recalculateMonthlyFromFirstMonth(
        this.querySelector('#add-price')?.value || '',
        this.querySelector('#add-installment-months')?.value || '',
        this.querySelector('#add-installment-first')?.value || ''
      );
      if (next !== null) monthlyInput.value = next;
    }
    this.updateInstallmentPreview();
  }

  updateInstallmentPreview() {
    updateInstallmentPreviewElement(this.querySelector('#installment-preview'), {
      currency: this.querySelector('#add-currency')?.value || '',
      totalRaw: this.querySelector('#add-price')?.value.trim() || '',
      monthsRaw: this.querySelector('#add-installment-months')?.value.trim() || '',
      firstRaw: this.querySelector('#add-installment-first')?.value.trim() || '',
      monthlyRaw: this.querySelector('#add-installment-monthly')?.value.trim() || '',
      startDate: this.querySelector('#add-date')?.value || '',
      memo: this.querySelector('#add-memo')?.value.trim() || ''
    });
  }

  escape(str) {
    return escapeHtml(str);
  }

  handlePriceInput(inputEl) {
    if (!inputEl) return;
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
    formatInputElementWithCommas(inputEl);
    this.updatePriceEvalBadge(parsePrice(inputEl.value));
  }

  updatePriceEvalBadge(sum) {
    updatePriceEvaluationBadge(
      this.querySelector('#add-price-eval-badge'),
      sum,
      this.querySelector('#add-currency')?.value || '',
      { isCancellation: this.isCancellation }
    );
  }

  setSubmittingState(submitting) {
    this.isSubmitting = Boolean(submitting);
    const submitBtn = this.querySelector('#btn-add');
    const step2SubmitBtn = this.querySelector('#btn-add-step2-submit');
    const step2BackBtn = this.querySelector('#btn-add-step2-back');

    if (submitBtn) {
      submitBtn.disabled = this.isSubmitting;
      submitBtn.classList.toggle('loading', this.isSubmitting);
      submitBtn.textContent = this.isSubmitting
        ? '등록 중...'
        : (this.isCancellation ? '↩️ 취소 등록' : (this.isInstallment ? '다음 →' : '추가'));
    }
    if (step2SubmitBtn) {
      step2SubmitBtn.disabled = this.isSubmitting;
      step2SubmitBtn.classList.toggle('loading', this.isSubmitting);
      step2SubmitBtn.textContent = this.isSubmitting ? '등록 중...' : '💳 할부 등록';
    }
    if (step2BackBtn) {
      step2BackBtn.disabled = this.isSubmitting;
    }
  }

  syncCurrencySymbol() {
    syncCurrencySymbolBadge(
      this.querySelector('#add-price-currency-symbol'),
      this.querySelector('#add-currency')?.value || ''
    );
  }

  calculatePriceSum(str) {
    return parsePrice(str);
  }

  selectOptionValue(selectEl, rawVal, fallbackList = null) {
    const resolvedFallback = Array.isArray(fallbackList)
      ? fallbackList
      : (selectEl && !('options' in selectEl) && (selectEl.id === 'add-owner' || selectEl === this.querySelector('#add-owner'))
        ? (this.options?.owners || [])
        : null);
    return selectOptionValue(selectEl, rawVal, resolvedFallback);
  }

  applyAiResult(result) {
    if (!result || !result.extracted) return;
    const ext = result.extracted;
    this.isAiPrefilled = true;

    const currSelect = this.querySelector('#add-currency');
    if (ext.currency) this.selectOptionValue(currSelect, ext.currency);
    this.syncCurrencySymbol();
    if (ext.kind) this.selectOptionValue(this.querySelector('#add-kind'), ext.kind);
    if (ext.method) this.selectOptionValue(this.querySelector('#add-method'), ext.method);
    if (ext.owner) this.selectOptionValue(this.querySelector('#add-owner'), ext.owner);

    const dateEl = this.querySelector('#add-date');
    if (dateEl && ext.date && /^\d{4}-\d{2}-\d{2}$/.test(ext.date)) {
      dateEl.value = ext.date;
    }
    this.syncDateWeekdayBadge();

    const priceEl = this.querySelector('#add-price');
    const numericPrice = Number(ext.price) || 0;
    const instMonths = Number(ext.installment_months) || 1;
    const isCancel = instMonths >= 2
      ? false
      : Boolean(this.isCancellation || ext.is_cancellation || numericPrice < 0);
    if (priceEl) {
      const absPrice = Math.abs(numericPrice);
      priceEl.value = absPrice > 0 ? formatNumberWithCommas(absPrice) : '';
    }
    this.setCancellationMode(isCancel);
    this.updatePriceEvalBadge(Math.abs(numericPrice));

    const memoEl = this.querySelector('#add-memo');
    if (memoEl && ext.memo !== undefined) {
      memoEl.value = String(ext.memo || '');
    }

    const monthsInput = this.querySelector('#add-installment-months');
    const firstInput = this.querySelector('#add-installment-first');
    const monthlyInput = this.querySelector('#add-installment-monthly');
    if (instMonths >= 2 && instMonths <= 120) {
      this.pendingInstallmentMonths = String(instMonths);
      if (monthsInput) monthsInput.value = String(instMonths);
      if (firstInput) firstInput.value = '';
      if (monthlyInput) monthlyInput.value = '';
      this._lastStep2TotalPrice = null;
      this.setInstallmentMode(true);
    } else {
      this.setInstallmentMode(this.isInstallment);
    }

    this.step = 1;
    this.switchTab('manual');

    if (typeof window === 'undefined' || window.innerWidth > 768) {
      priceEl?.focus?.();
    }
  }

  handleImageSelected(file) {
    if (!file) return;
    const isImageType = (file.type && file.type.startsWith('image/')) ||
      /\.(png|jpe?g|webp|gif|heic|heif|bmp)$/i.test(file.name || '');
    if (!isImageType) {
      this.setStatus('error', '이미지 파일(JPG, PNG, WEBP, GIF, HEIC)만 선택할 수 있습니다.');
      return;
    }

    this.revokePreviewUrl();
    this.selectedImageFile = file;

    const prompt = this.querySelector('#ai-image-prompt');
    const preview = this.querySelector('#ai-image-preview');
    const thumb = this.querySelector('#ai-image-preview-thumb');
    const nameEl = this.querySelector('#ai-image-name');
    const sizeEl = this.querySelector('#ai-image-size');

    if (prompt) prompt.style.display = 'none';
    if (preview) preview.style.display = 'flex';
    if (nameEl) nameEl.textContent = file.name || 'clipboard-image.png';
    if (sizeEl) sizeEl.textContent = this.formatSize(file.size);

    if (thumb && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      this.previewObjectUrl = URL.createObjectURL(file);
      thumb.src = this.previewObjectUrl;
    }

    this.setStatus('', '');
  }

  clearSelectedImage() {
    this.revokePreviewUrl();
    this.selectedImageFile = null;
    const imgInput = this.querySelector('#ai-image-input');
    if (imgInput) imgInput.value = '';

    const prompt = this.querySelector('#ai-image-prompt');
    const preview = this.querySelector('#ai-image-preview');
    const thumb = this.querySelector('#ai-image-preview-thumb');
    if (thumb) thumb.removeAttribute('src');
    if (prompt) prompt.style.display = 'block';
    if (preview) preview.style.display = 'none';
  }

  async handleTextFileSelected(file) {
    if (!file) return;
    this.selectedTextFile = file;

    const prompt = this.querySelector('#ai-text-prompt');
    const pill = this.querySelector('#ai-text-file-pill');
    const nameEl = this.querySelector('#ai-text-file-name');
    const sizeEl = this.querySelector('#ai-text-file-size');
    const textarea = this.querySelector('#ai-text-input');

    if (prompt) prompt.style.display = 'none';
    if (pill) pill.style.display = 'flex';
    if (nameEl) nameEl.textContent = file.name;
    if (sizeEl) sizeEl.textContent = this.formatSize(file.size);

    try {
      const content = await file.text();
      if (textarea) textarea.value = content;
      this.setStatus('', '');
    } catch (err) {
      this.setStatus('error', `텍스트 파일을 읽지 못했습니다: ${err.message}`);
    }
  }

  clearSelectedTextFile() {
    this.selectedTextFile = null;
    const textFileInput = this.querySelector('#ai-text-file-input');
    if (textFileInput) textFileInput.value = '';

    const prompt = this.querySelector('#ai-text-prompt');
    const pill = this.querySelector('#ai-text-file-pill');
    if (prompt) prompt.style.display = 'block';
    if (pill) pill.style.display = 'none';
  }

  revokePreviewUrl() {
    if (this.previewObjectUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(this.previewObjectUrl); } catch (_) {}
      this.previewObjectUrl = null;
    }
  }

  formatSize(bytes) {
    return formatFileSize(bytes);
  }

  setStatus(type, msg) {
    const statusEl = this.querySelector('#ai-modal-status');
    if (!statusEl) return;
    statusEl.className = type ? `migration-status ${type}` : 'migration-status';
    statusEl.textContent = msg || '';
  }

  setAnalyzingState(analyzing) {
    this.isAnalyzing = Boolean(analyzing);
    const submitBtn = this.querySelector('#btn-ai-submit');
    const progressEl = this.querySelector('#ai-analyze-progress');
    if (submitBtn) {
      submitBtn.disabled = this.isAnalyzing;
      submitBtn.textContent = this.isAnalyzing
        ? '분석 중...'
        : (this.activeTab === 'text' ? '✨ 텍스트에서 추출' : '✨ 이미지에서 추출');
    }
    if (progressEl) {
      progressEl.style.display = this.isAnalyzing ? 'block' : 'none';
    }
  }

  async refreshSettingsStatus() {
    const warnEl = this.querySelector('#ai-key-warning');
    try {
      const settings = await api.getAiSettings();
      if (warnEl) warnEl.style.display = settings.hasApiKey ? 'none' : 'flex';
    } catch (_) {
      if (warnEl) warnEl.style.display = 'none';
    }
  }

  async handleAiSubmit() {
    if (this.isAnalyzing || this.step !== 1 || this.activeTab === 'manual') return;

    const inputType = this.activeTab === 'text' ? 'text' : 'image';
    let file = null;
    let text = '';

    if (inputType === 'image') {
      if (!this.selectedImageFile) {
        this.setStatus('error', '분석할 영수증 또는 명세표 이미지를 선택해 주세요.');
        return;
      }
      file = this.selectedImageFile;
    } else {
      text = this.querySelector('#ai-text-input')?.value?.trim() || '';
      file = this.selectedTextFile;
      if (!text && !file) {
        this.setStatus('error', '텍스트 파일을 업로드하거나 결제 내역 텍스트를 입력해 주세요.');
        this.querySelector('#ai-text-input')?.focus();
        return;
      }
    }

    const token = ++this._analyzeToken;
    this.setAnalyzingState(true);
    this.setStatus('info', 'Gemini AI로 지출 내역을 분석하고 있습니다...');

    try {
      const result = await api.analyzeWithAi({ inputType, file, text });
      if (token !== this._analyzeToken || !this.classList.contains('open')) return;

      this.clearSelectedImage();
      this.clearSelectedTextFile();
      const textArea = this.querySelector('#ai-text-input');
      if (textArea) textArea.value = '';
      this.setStatus('', '');

      this.applyAiResult(result);

      this.dispatchEvent(new CustomEvent('ai-analysis-completed', {
        bubbles: true,
        composed: true,
        detail: result
      }));
    } catch (err) {
      if (token !== this._analyzeToken) return;
      this.setStatus('error', `❌ ${err.message}`);
      if (err.code === 'API_KEY_MISSING') {
        const warnEl = this.querySelector('#ai-key-warning');
        if (warnEl) warnEl.style.display = 'flex';
      }
    } finally {
      if (token === this._analyzeToken) {
        this.setAnalyzingState(false);
      }
    }
  }

  submitCurrentTab() {
    if (this.step === 2) return this.submitInstallment();
    if (this.activeTab === 'manual') return this.submitItem();
    return this.handleAiSubmit();
  }

  validateStep1() {
    const form = this.querySelector('#add-form');
    if (form && typeof form.reportValidity === 'function' && !form.reportValidity()) {
      return null;
    }

    const data = this.getStep1Data();
    const firstEmpty = [
      ['#add-currency', data.currency],
      ['#add-date', data.date],
      ['#add-kind', data.kind],
      ['#add-method', data.method],
      ['#add-owner', data.owner],
      ['#add-price', data.price]
    ].find(([, val]) => !val);

    if (firstEmpty) {
      this.querySelector(firstEmpty[0])?.focus?.();
      return null;
    }
    return data;
  }

  confirmDuplicateItemIfNeeded(data, numericPrice) {
    if (!this.existingItems || this.existingItems.length === 0) return true;
    const duplicateFound = this.existingItems.find((i) =>
      i.date === data.date &&
      Number(i.price) === numericPrice &&
      (data.memo ? i.memo === data.memo : (!i.memo && i.kind === data.kind && i.owner === data.owner))
    );
    if (!duplicateFound) return true;

    const confirmMsg = `[중복 등록 확인]\n${data.date}에 동일한 내역이 이미 존재합니다:\n` +
      `- 금액: ${formatCurrency(numericPrice, data.country)}\n` +
      `- 분류: ${duplicateFound.kind}\n` +
      `- 메모: ${duplicateFound.memo || '(없음)'}\n\n` +
      `그래도 중복으로 추가하시겠습니까?`;
    return confirm(confirmMsg);
  }

  confirmDuplicateInstallmentIfNeeded(data, scheduleResult) {
    if (!this.existingItems || this.existingItems.length === 0) return true;
    const firstEntry = scheduleResult.schedule[0];
    const duplicateFound = this.existingItems.find((i) =>
      i.date === firstEntry.date &&
      Number(i.price) === firstEntry.price &&
      i.memo === firstEntry.memo
    );
    if (!duplicateFound) return true;

    const confirmMsg = `[할부 중복 등록 확인]\n${firstEntry.date}에 동일한 1회차 할부 내역이 이미 존재합니다:\n` +
      `- 1회차 금액: ${formatCurrency(firstEntry.price, data.country)}\n` +
      `- 메모: ${duplicateFound.memo}\n\n` +
      `그래도 ${scheduleResult.months}개월 할부를 추가하시겠습니까?`;
    return confirm(confirmMsg);
  }

  submitItem() {
    if (this.isSubmitting) return;

    this.addLinkedItemIdsFromInput();

    const data = this.validateStep1();
    if (!data) return;

    if (this.isInstallment) {
      this.goToStep(2);
      return;
    }

    const rawPrice = parsePrice(data.price);
    const isCancellation = Boolean(this.isCancellation || data.is_cancellation || rawPrice < 0);
    const numericPrice = normalizeSignedPrice(rawPrice, isCancellation);
    if (!this.confirmDuplicateItemIfNeeded(data, numericPrice)) return;

    if (!this.isAiPrefilled) {
      this.saveLatestManualInput(data);
    }
    this.setSubmittingState(true);
    this.dispatchEvent(new CustomEvent('add-item', {
      bubbles: true,
      composed: true,
      detail: {
        ...data,
        price: numericPrice,
        is_cancellation: isCancellation,
        linked_item_ids: serializeLinkedItemIds(this.linkedItemIds)
      }
    }));
  }

  submitInstallment() {
    if (this.isSubmitting) return;

    const data = this.getStep1Data();
    const monthsInput = this.querySelector('#add-installment-months');
    const firstInput = this.querySelector('#add-installment-first');
    const monthlyInput = this.querySelector('#add-installment-monthly');

    const monthsVal = monthsInput?.value.trim() || '';
    const firstVal = firstInput?.value.trim() || '';
    const monthlyVal = monthlyInput?.value.trim() || '';

    const res = computeInstallmentSchedule({
      totalPrice: data.price,
      firstMonthPrice: firstVal,
      monthlyPrice: monthlyVal,
      months: monthsVal,
      startDate: data.date,
      memo: data.memo
    });

    if (!res.valid) {
      this.updateInstallmentPreview();
      if (!monthsVal || Number(monthsVal) < 2) {
        monthsInput?.focus?.();
      } else if (!firstVal) {
        firstInput?.focus?.();
      } else if (!monthlyVal) {
        monthlyInput?.focus?.();
      } else {
        firstInput?.focus?.();
      }
      return;
    }

    if (!this.confirmDuplicateInstallmentIfNeeded(data, res)) return;

    if (!this.isAiPrefilled) {
      this.saveLatestManualInput(data);
    }
    this.setSubmittingState(true);
    this.dispatchEvent(new CustomEvent('add-installment', {
      bubbles: true,
      composed: true,
      detail: {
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
      }
    }));
  }
}

customElements.define('expense-add', ExpenseAdd);
