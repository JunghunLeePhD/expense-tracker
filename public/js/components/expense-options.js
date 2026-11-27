import { api } from '../api.js';
import { store } from '../store.js';
import { escapeHtml, formatFileSize, sanitizeOptionValue } from '../utils/format.js';
import { exportDb, harvestOptionsFromItems, parseCsvToItems } from '../utils/csv.js';
import { bindFileDropzone } from '../utils/form-helpers.js';

/**
 * <expense-options>
 * Manage category options (Currency, Kind, Method, Owner), User Theme Settings,
 * Gemini AI Settings, and Data Migration/Export/Reset.
 */
export class ExpenseOptions extends HTMLElement {
  constructor() {
    super();
    this.options = [];
    this.activeTab = 'categories'; // 'categories' | 'user' | 'ai' | 'migration'
    this.selectedFile = null;
    this.isPromptExpanded = false;
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="modal-backdrop" data-action="close"></div>
      <div class="modal-dialog modal-options" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div class="modal-tabs" role="tablist" aria-label="설정 탭">
            <button type="button" class="btn-modal-tab active" data-tab="categories" role="tab" aria-selected="true" aria-label="카테고리 관리" title="카테고리 관리"><span class="tab-icon" aria-hidden="true">⚙️</span><span class="tab-text">카테고리</span></button>
            <button type="button" class="btn-modal-tab" data-tab="user" role="tab" aria-selected="false" aria-label="사용자 설정" title="사용자 설정"><span class="tab-icon" aria-hidden="true">🎨</span><span class="tab-text">사용자</span></button>
            <button type="button" class="btn-modal-tab" data-tab="ai" role="tab" aria-selected="false" aria-label="AI 설정" title="AI 설정"><span class="tab-icon" aria-hidden="true">✨</span><span class="tab-text">AI 설정</span></button>
            <button type="button" class="btn-modal-tab" data-tab="migration" role="tab" aria-selected="false" aria-label="백업·이관 및 초기화" title="백업·이관 및 초기화"><span class="tab-icon" aria-hidden="true">📦</span><span class="tab-text">백업·이관</span></button>
          </div>
          <button type="button" class="btn-close" data-action="close" aria-label="Close" title="닫기">&times;</button>
        </div>

        <div class="modal-body">
          <!-- Tab 1: Category Options -->
          <div class="tab-pane active" id="pane-categories">
            <div class="ai-settings-shell categories-settings-shell">
              <div class="ai-section-card categories-add-card">
                <div class="ai-section-header">
                  <label for="new-opt-value" class="ai-section-title">➕ 새 옵션 추가</label>
                  <span class="ai-section-badge">통화 · 분류 · 결제수단 · 소유자</span>
                </div>
                <form id="add-option-form" class="add-option-form">
                  <select id="new-opt-category" class="ai-modern-select" aria-label="카테고리 선택" required>
                    <option value="currency">Currency (통화)</option>
                    <option value="kind">Kind (분류)</option>
                    <option value="method">Method (결제수단)</option>
                    <option value="owner">Owner (소유자)</option>
                  </select>
                  <div class="add-option-input-row">
                    <input type="text" id="new-opt-value" class="ai-modern-input" placeholder="옵션 이름 입력" autocomplete="off" required />
                    <button type="submit" class="btn btn-primary add-option-submit-btn" id="btn-add-option">추가</button>
                  </div>
                </form>
                <div class="ai-settings-hint categories-order-hint">
                  💡 각 카테고리의 <strong>첫 번째 옵션</strong>이 추가창 기본값으로 적용됩니다. ◀ ▶ 버튼 또는 드래그로 순서를 변경하세요.
                </div>
              </div>

              <div class="options-sections" id="options-container">
                <!-- Populated dynamically -->
              </div>
            </div>
          </div>

          <!-- Tab 2: Gemini AI Settings -->
          <div class="tab-pane" id="pane-ai" style="display: none;">
            <div class="ai-settings-shell">
              <form id="ai-settings-form" class="ai-settings-form">
                <div class="ai-section-card">
                  <div class="ai-section-header">
                    <label for="ai-api-key-input" class="ai-section-title">🔑 Gemini API Key</label>
                    <div class="ai-section-header-actions">
                      <a
                        href="https://aistudio.google.com/app/apikey"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="ai-studio-link"
                      >AI Studio 키 발급 ↗</a>
                    </div>
                  </div>
                  <div class="ai-key-input-row">
                    <div class="ai-key-input-shell">
                      <svg class="ai-key-leading-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4"></path>
                      </svg>
                      <input
                        type="password"
                        id="ai-api-key-input"
                        autocomplete="off"
                        placeholder="Gemini API Key 입력"
                      />
                      <button type="button" class="btn btn-secondary btn-sm" id="btn-toggle-ai-key-vis" title="API Key 보기/숨기기" aria-label="API Key 보기/숨기기" aria-pressed="false">
                        <svg class="ai-key-vis-icon icon-eye" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                          <circle cx="12" cy="12" r="3"></circle>
                        </svg>
                        <svg class="ai-key-vis-icon icon-eye-off" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="display: none;">
                          <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                          <line x1="1" y1="1" x2="23" y2="23"></line>
                        </svg>
                      </button>
                    </div>
                    <button type="button" class="btn btn-secondary ai-btn-test-conn" id="btn-ai-test-connection" title="AI 서버 연결 상태 확인">🔌 연결 테스트</button>
                  </div>
                  <div id="ai-settings-status" class="migration-status ai-status-banner"></div>
                  <div class="ai-settings-hint" id="ai-key-hint">
                    API Key는 서버에 안전하게 저장되며 브라우저로 다시 노출되지 않습니다.
                  </div>
                </div>

                <div class="ai-section-card">
                  <div class="ai-section-header">
                    <label for="ai-model-select" class="ai-section-title">🧠 분석 모델 (Model)</label>
                    <span class="ai-section-badge">속도 · 정확도 선택</span>
                  </div>
                  <select id="ai-model-select" class="ai-modern-select"></select>
                  <input
                    type="text"
                    id="ai-model-custom"
                    class="ai-modern-input"
                    placeholder="예: gemini-3.5-flash-lite"
                    style="display: none;"
                  />
                </div>

                <div class="ai-section-card ai-prompt-section">
                  <div class="ai-prompt-toggle-row">
                    <div class="ai-prompt-title-group">
                      <label for="ai-prompt-input" class="ai-section-title">📝 분석 프롬프트 (Prompt)</label>
                      <span class="ai-section-sub">JSON 추출 항목 및 지침 커스터마이징</span>
                    </div>
                    <button
                      type="button"
                      class="btn btn-secondary btn-sm btn-ai-prompt-toggle"
                      id="btn-toggle-ai-prompt"
                      aria-expanded="false"
                      aria-controls="ai-prompt-details"
                    >
                      상세 보기 ▼
                    </button>
                  </div>
                  <div class="ai-prompt-details" id="ai-prompt-details" style="display: none;">
                    <textarea
                      id="ai-prompt-input"
                      class="ai-textarea ai-prompt-textarea"
                      rows="6"
                      placeholder="Gemini AI 분석 프롬프트"
                    ></textarea>
                    <div class="ai-settings-hint ai-prompt-callout">
                      등록된 통화·분류·결제수단·소유자 목록과 오늘 날짜는 분석 요청 시 자동으로 함께 전달됩니다.
                    </div>
                  </div>
                </div>

                <div class="ai-settings-actions">
                  <button type="button" class="btn btn-secondary" id="btn-ai-settings-reset">↺ 초기화</button>
                  <button type="submit" class="btn btn-primary" id="btn-ai-settings-save">💾 설정 저장</button>
                </div>
              </form>
            </div>
          </div>

          <!-- Tab 3: Migration, Export & Reset -->
          <div class="tab-pane" id="pane-migration" style="display: none;">
            <div class="migration-container">
              <!-- Drag & Drop SQLite DB / CSV Import Card -->
              <div class="migration-card ai-section-card migration-dropzone-card">
                <div class="ai-section-header">
                  <span class="ai-section-title">📂 데이터 가져오기 (Import &amp; Migration)</span>
                  <span class="ai-section-badge">SQLite · CSV</span>
                </div>

                <div class="migration-dropzone" id="db-dropzone">
                  <input type="file" id="db-file-input" accept=".sqlite,.db,.db3,.sqlite3,.csv" class="dropzone-hidden-input" />

                  <div class="dropzone-content" id="dropzone-prompt">
                    <div class="dropzone-icon">🗄️</div>
                    <h4 class="dropzone-title">SQLite DB 파일을 여기에 끌어다 놓으세요</h4>
                    <p class="dropzone-subtitle"><code>.db</code>, <code>.sqlite</code> 파일을 드롭하거나 <span class="dropzone-browse-link">파일 선택</span>을 클릭하세요</p>
                    <div class="dropzone-badge-list">
                      <span class="badge-tag">SQLite (.sqlite / .db)</span>
                      <span class="badge-tag">CSV 내보내기 파일 (.csv)</span>
                    </div>
                  </div>

                  <div class="dropzone-file-preview" id="dropzone-file-preview" style="display: none;">
                    <div class="preview-file-icon" id="preview-file-icon">🗃️</div>
                    <div class="preview-file-info">
                      <div class="preview-file-name" id="preview-file-name">database.sqlite</div>
                      <div class="preview-file-meta">
                        <span class="preview-file-size" id="preview-file-size">1.2 MB</span>
                        <span class="preview-file-type" id="preview-file-type">SQLite 데이터베이스</span>
                      </div>
                    </div>
                    <button type="button" class="btn-remove-preview" id="btn-remove-preview" title="파일 변경">&times;</button>
                  </div>
                </div>

                <div class="dropzone-actions" id="dropzone-actions" style="display: none;">
                  <button type="button" class="btn btn-primary btn-run-migration" id="btn-run-dropzone-migration">
                    🚀 마이그레이션 실행 (Migrate Now)
                  </button>
                </div>

                <div id="dropzone-progress-bar" class="migration-progress" style="display: none;">
                  <div class="progress-bar-fill"></div>
                </div>
                <div id="dropzone-migration-status" class="migration-status ai-status-banner"></div>
              </div>

              <!-- Data Export & Backup Section -->
              <div class="migration-card ai-section-card export-card">
                <div class="ai-section-header">
                  <h4 class="ai-section-title" style="margin: 0;">
                    <span>💾</span> 데이터 내보내기 &amp; 백업 (Export &amp; Backup)
                  </h4>
                  <span class="ai-section-badge">전체 내역 · 카테고리</span>
                </div>
                <p class="migration-card-subtitle">
                  현재 등록된 모든 지출 내역과 카테고리를 단일 SQLite 데이터베이스(<code>.db</code>) 또는 Excel 호환 CSV 파일로 내보냅니다.
                </p>
                <div class="migration-export-actions">
                  <button type="button" class="btn btn-secondary migration-export-btn" id="btn-export-db-modal">
                    <span>🗄️</span> <strong>SQLite DB 다운로드 (.db)</strong>
                  </button>
                  <button type="button" class="btn btn-secondary migration-export-btn" id="btn-export-csv-modal">
                    <span>📥</span> <strong>CSV 내보내기 (.csv)</strong>
                  </button>
                </div>
              </div>

              <!-- Data Initialization / Danger Zone -->
              <div class="migration-card ai-section-card migration-card-danger">
                <div class="ai-section-header">
                  <h4 class="migration-card-title ai-section-title danger-title" style="margin: 0;">
                    <span>⚠️</span> 데이터 초기화 및 전체 삭제
                  </h4>
                  <span class="ai-section-badge danger-badge">주의 · 복구 불가</span>
                </div>
                <p class="migration-card-subtitle danger-subtitle">
                  등록된 모든 지출 내역을 삭제하거나, 기본 카테고리 옵션으로 공장 초기화합니다. 이 작업은 되돌릴 수 없으므로 미리 백업하는 것을 권장합니다.
                </p>
                <div class="reset-actions-grid">
                  <button type="button" class="btn btn-danger reset-action-btn" id="btn-clear-expenses">
                    <span>🗑️</span> <strong>지출 내역 전체 삭제</strong>
                  </button>
                  <button type="button" class="btn btn-danger-dark reset-action-btn" id="btn-reset-all-data">
                    <span>🔄</span> <strong>전체 데이터 초기화</strong>
                  </button>
                </div>
                <div id="reset-status-feedback" class="migration-status ai-status-banner"></div>
              </div>
            </div>
          </div>

          <!-- Tab 4: User Settings -->
          <div class="tab-pane" id="pane-user" style="display: none;">
            <div class="user-settings-shell">
              <div class="ai-section-card user-settings-card">
                <div class="ai-section-header">
                  <span class="ai-section-title">🌗 화면 테마 (라이트 / 다크 모드)</span>
                  <button type="button" class="theme-pill-switch is-dark" id="theme-toggle-switch-options" role="switch" aria-checked="true" aria-label="다크/라이트 모드 전환" title="테마 전환 [Alt+L]">
                    <span class="switch-track">
                      <span class="switch-icon switch-sun" aria-hidden="true">☀️</span>
                      <span class="switch-thumb"></span>
                      <span class="switch-icon switch-moon" aria-hidden="true">🌙</span>
                    </span>
                  </button>
                </div>
                <p class="ai-field-hint">선택한 테마는 사용자 설정(<code>expense_user_settings</code>)으로 브라우저에 저장됩니다.</p>
                <div class="user-option-pills" id="user-theme-options" role="radiogroup" aria-label="테마 선택">
                  <button type="button" class="user-option-btn" data-theme-pref="light">
                    <span>☀️</span> <strong>라이트 모드</strong>
                  </button>
                  <button type="button" class="user-option-btn" data-theme-pref="dark">
                    <span>🌙</span> <strong>다크 모드</strong>
                  </button>
                  <button type="button" class="user-option-btn" data-theme-pref="system">
                    <span>💻</span> <strong>시스템 설정</strong>
                  </button>
                </div>
              </div>

              <div class="ai-settings-actions user-settings-actions">
                <button type="button" class="btn btn-primary" id="btn-save-user-settings">사용자 설정 저장</button>
              </div>
              <div id="user-settings-status" class="migration-status ai-status-banner"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.bindEvents();
    this.syncUserSettingsUi();

    this._unsubs.push(
      store.subscribe('options', (options) => {
        this.options = options || [];
        this.renderOptionsList();
      }),
      store.subscribe('isOptionsOpen', (isOpen) => {
        if (isOpen) {
          this.open(false);
        } else {
          this.close(false);
        }
      }),
      store.subscribe('themePreference', () => this.syncUserSettingsUi()),
      store.subscribe('activeTheme', () => this.syncUserSettingsUi())
    );
  }

  disconnectedCallback() {
    this._unsubs.forEach((unsub) => unsub());
    this._unsubs = [];
  }

  setBannerStatus(selector, type, message = '') {
    const el = this.querySelector(selector);
    if (!el) return;
    el.className = type ? `migration-status ${type}` : 'migration-status';
    el.textContent = message;
  }

  bindEvents() {
    this.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'close') {
        this.close();
      }

      const tabBtn = e.target.closest('.btn-modal-tab');
      if (tabBtn) {
        this.switchTab(tabBtn.dataset.tab);
        return;
      }

      const moveBtn = e.target.closest('[data-move-option-id]');
      if (moveBtn) {
        const id = moveBtn.dataset.moveOptionId;
        const dir = Number(moveBtn.dataset.moveDir);
        const category = moveBtn.dataset.moveCategory;
        if (id && dir && category) {
          this.moveOption(category, id, dir);
        }
        return;
      }

      const delBtn = e.target.closest('[data-delete-option-id]');
      if (delBtn) {
        const id = delBtn.dataset.deleteOptionId || delBtn.getAttribute('data-delete-option-id');
        const name = delBtn.dataset.optionName || delBtn.getAttribute('data-option-name');

        if (!id || id === 'NaN' || id === 'undefined') {
          alert('옵션 ID를 확인할 수 없습니다. 브라우저를 새로고침(Cmd+Shift+R)해 주세요.');
          return;
        }
        if (confirm(`'${name}' 옵션을 삭제하시겠습니까?`)) {
          this.dispatchEvent(new CustomEvent('delete-option', {
            bubbles: true,
            composed: true,
            detail: { id }
          }));
        }
      }
    });

    this.querySelector('.modal-tabs')?.addEventListener('keydown', (e) => {
      const tabs = Array.from(this.querySelectorAll('.modal-tabs .btn-modal-tab'));
      if (tabs.length === 0) return;
      const currentIdx = tabs.indexOf(e.target.closest('.btn-modal-tab'));
      if (currentIdx === -1) return;

      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (currentIdx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      else return;

      e.preventDefault();
      const targetTab = tabs[nextIdx];
      this.switchTab(targetTab.dataset.tab);
      targetTab.focus();
    });

    const form = this.querySelector('#add-option-form');
    const newOptInput = this.querySelector('#new-opt-value');
    const stripOptionInputSpaces = () => {
      if (!newOptInput) return;
      const raw = newOptInput.value;
      const sanitized = sanitizeOptionValue(raw);
      if (sanitized !== raw) {
        const selStart = newOptInput.selectionStart;
        newOptInput.value = sanitized;
        if (typeof selStart === 'number') {
          const removedBefore = raw.slice(0, selStart).replace(/\S+/g, '').length;
          const nextPos = Math.max(0, selStart - removedBefore);
          try { newOptInput.setSelectionRange(nextPos, nextPos); } catch (_) {}
        }
      }
    };
    newOptInput?.addEventListener('input', (e) => {
      if (!e?.isComposing) stripOptionInputSpaces();
    });
    newOptInput?.addEventListener('compositionend', () => stripOptionInputSpaces());

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const catSelect = this.querySelector('#new-opt-category');
      const valInput = this.querySelector('#new-opt-value');
      let category = catSelect.value;
      if (category.toLowerCase() === 'country') category = 'Currency';
      const option = sanitizeOptionValue(valInput.value);

      if (!option) {
        valInput.value = '';
        return;
      }
      this.dispatchEvent(new CustomEvent('add-option', {
        bubbles: true,
        composed: true,
        detail: { category, option }
      }));
      valInput.value = '';
    });

    this.setupDropzone();
    this.setupOptionReorderingDragDrop();

    this.querySelector('#btn-export-db-modal')?.addEventListener('click', () => exportDb());
    this.querySelector('#btn-export-csv-modal')?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('export-csv', { bubbles: true, composed: true }));
    });

    this.querySelector('#btn-clear-expenses')?.addEventListener('click', () => this.handleClearExpenses());
    this.querySelector('#btn-reset-all-data')?.addEventListener('click', () => this.handleResetAllData());

    this.querySelector('#ai-settings-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleSaveAiSettings();
    });
    this.querySelector('#ai-model-select')?.addEventListener('change', () => this.syncAiModelCustomInput());
    this.querySelector('#btn-toggle-ai-key-vis')?.addEventListener('click', () => {
      const input = this.querySelector('#ai-api-key-input');
      if (input) this.setAiKeyVisibility(input.type === 'password');
    });
    this.querySelector('#btn-ai-test-connection')?.addEventListener('click', () => this.handleTestAiConnection());
    this.querySelector('#btn-ai-settings-reset')?.addEventListener('click', () => this.handleResetAiSettings());
    this.querySelector('#btn-toggle-ai-prompt')?.addEventListener('click', () => {
      this.setAiPromptExpanded(!this.isPromptExpanded);
    });

    this.querySelector('#theme-toggle-switch-options')?.addEventListener('click', () => {
      const next = store.toggleTheme();
      this.setUserSettingsStatus(next === 'dark' ? '🌙 다크 모드로 전환 및 저장되었습니다.' : '☀️ 라이트 모드로 전환 및 저장되었습니다.');
    });

    this.querySelectorAll('[data-theme-pref]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pref = btn.dataset.themePref;
        if (!pref) return;
        store.setTheme(pref);
        const labels = { light: '☀️ 라이트 모드', dark: '🌙 다크 모드', system: '💻 시스템 설정' };
        this.setUserSettingsStatus(`${labels[pref] || pref} 테마가 사용자 설정에 저장되었습니다.`);
      });
    });

    this.querySelector('#btn-save-user-settings')?.addEventListener('click', () => {
      const { themePreference } = store.getState();
      store.saveUserSettings({ themePreference });
      this.setUserSettingsStatus('✓ 사용자 설정이 저장되었습니다.');
    });
  }

  syncUserSettingsUi() {
    const state = store.getState();
    const pref = state.themePreference || 'dark';
    const isDark = state.activeTheme === 'dark';

    const sw = this.querySelector('#theme-toggle-switch-options');
    if (sw) {
      sw.classList.toggle('is-dark', isDark);
      sw.setAttribute('aria-checked', String(isDark));
    }

    this.querySelectorAll('[data-theme-pref]').forEach((btn) => {
      const active = btn.dataset.themePref === pref;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  setUserSettingsStatus(message) {
    this.setBannerStatus('#user-settings-status', 'success', message);
  }

  setAiPromptExpanded(expanded) {
    this.isPromptExpanded = Boolean(expanded);
    const details = this.querySelector('#ai-prompt-details');
    const toggleBtn = this.querySelector('#btn-toggle-ai-prompt');
    if (details) details.style.display = this.isPromptExpanded ? 'flex' : 'none';
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-expanded', String(this.isPromptExpanded));
      toggleBtn.textContent = this.isPromptExpanded ? '접기 ▲' : '상세 보기 ▼';
    }
  }

  setupDropzone() {
    const dropzone = this.querySelector('#db-dropzone');
    const fileInput = this.querySelector('#db-file-input');
    const removeBtn = this.querySelector('#btn-remove-preview');
    const runBtn = this.querySelector('#btn-run-dropzone-migration');
    if (!dropzone || !fileInput) return;

    bindFileDropzone(dropzone, fileInput, {
      removeBtnEl: removeBtn,
      ignoreSelectors: ['#btn-run-dropzone-migration'],
      onFile: (file, autoRun) => this.handleSelectedFile(file, autoRun),
      onRemove: () => this.clearSelectedFile()
    });

    runBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.runDroppedFileMigration();
    });
  }

  handleSelectedFile(file, autoRun = false) {
    if (!file) return;
    this.selectedFile = file;

    const prompt = this.querySelector('#dropzone-prompt');
    const preview = this.querySelector('#dropzone-file-preview');
    const actions = this.querySelector('#dropzone-actions');
    const nameEl = this.querySelector('#preview-file-name');
    const sizeEl = this.querySelector('#preview-file-size');
    const typeEl = this.querySelector('#preview-file-type');
    const iconEl = this.querySelector('#preview-file-icon');

    if (prompt) prompt.style.display = 'none';
    if (preview) preview.style.display = 'flex';
    if (actions) actions.style.display = 'block';
    this.setBannerStatus('#dropzone-migration-status', '', '');

    if (nameEl) nameEl.textContent = file.name;
    if (sizeEl) sizeEl.textContent = this.formatSize(file.size);

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.csv')) {
      if (iconEl) iconEl.textContent = '📄';
      if (typeEl) typeEl.textContent = 'CSV 파일';
    } else if (/\.(sqlite|db|db3|sqlite3)$/.test(lowerName)) {
      if (iconEl) iconEl.textContent = '🗄️';
      if (typeEl) typeEl.textContent = 'SQLite 데이터베이스';
    } else {
      if (iconEl) iconEl.textContent = '🗃️';
      if (typeEl) typeEl.textContent = '데이터베이스 파일';
    }

    if (autoRun) this.runDroppedFileMigration();
  }

  clearSelectedFile() {
    this.selectedFile = null;
    const fileInput = this.querySelector('#db-file-input');
    if (fileInput) fileInput.value = '';

    const prompt = this.querySelector('#dropzone-prompt');
    const preview = this.querySelector('#dropzone-file-preview');
    const actions = this.querySelector('#dropzone-actions');
    const progress = this.querySelector('#dropzone-progress-bar');

    if (prompt) prompt.style.display = 'block';
    if (preview) preview.style.display = 'none';
    if (actions) actions.style.display = 'none';
    if (progress) progress.style.display = 'none';
    this.setBannerStatus('#dropzone-migration-status', '', '');
  }

  formatSize(bytes) {
    return formatFileSize(bytes);
  }

  setDroppedFile(file, autoRun = true) {
    this.switchTab('migration');
    this.handleSelectedFile(file, autoRun);
  }

  async runDroppedFileMigration() {
    if (!this.selectedFile) return;

    const file = this.selectedFile;
    const statusDiv = this.querySelector('#dropzone-migration-status');
    const progressBar = this.querySelector('#dropzone-progress-bar');
    const runBtn = this.querySelector('#btn-run-dropzone-migration');
    const removeBtn = this.querySelector('#btn-remove-preview');

    if (runBtn) runBtn.disabled = true;
    if (removeBtn) removeBtn.disabled = true;
    if (progressBar) progressBar.style.display = 'block';
    this.setBannerStatus('#dropzone-migration-status', 'info', '데이터베이스 업로드 및 마이그레이션 실행 중...');

    try {
      const lowerName = file.name.toLowerCase();
      let result;

      if (lowerName.endsWith('.csv')) {
        const text = await file.text();
        const items = this.parseCsv(text);
        if (items.length === 0) {
          throw new Error('CSV 파일에서 유효한 지출 항목을 찾을 수 없습니다.');
        }
        const options = harvestOptionsFromItems(items);
        result = await api.importLegacyData({ items, options });
      } else {
        result = await api.migrateDbFile(file);
      }

      statusDiv.className = 'migration-status success';
      const itemsCount = result.itemsMigrated !== undefined ? result.itemsMigrated : 0;
      const optionsCount = result.optionsMigrated !== undefined ? result.optionsMigrated : 0;
      const skippedCount = result.skippedDuplicates !== undefined ? result.skippedDuplicates : 0;

      statusDiv.innerHTML = `
        <div style="margin-top: 0.35rem;">
          <div style="font-weight: 700; color: #15803d;">✓ 마이그레이션 성공! (<code>${this.escape(file.name)}</code>)</div>
          <div style="font-size: 0.82rem; font-weight: normal; margin-top: 0.25rem; color: var(--color-text-muted);">
            • 가져온 지출 내역: <strong style="color: #15803d;">${itemsCount}</strong>건 &nbsp;|&nbsp;
            • 새 카테고리 수집: <strong style="color: #15803d;">${optionsCount}</strong>건 &nbsp;|&nbsp;
            • 중복 건너뜀: <strong>${skippedCount}</strong>건
          </div>
          <button type="button" class="btn btn-primary" data-action="close" style="margin-top: 0.65rem; width: 100%;">
            👉 마이그레이션된 전체 내역 확인하기 (창 닫기)
          </button>
        </div>
      `;

      this.dispatchEvent(new CustomEvent('migration-completed', { bubbles: true, composed: true }));
    } catch (err) {
      this.setBannerStatus('#dropzone-migration-status', 'error', `❌ 마이그레이션 실패: ${err.message}`);
    } finally {
      if (progressBar) progressBar.style.display = 'none';
      if (runBtn) runBtn.disabled = false;
      if (removeBtn) removeBtn.disabled = false;
    }
  }

  switchTab(tabName) {
    this.activeTab = tabName;
    this.querySelectorAll('.btn-modal-tab').forEach((btn) => {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    const panes = {
      categories: this.querySelector('#pane-categories'),
      user: this.querySelector('#pane-user'),
      ai: this.querySelector('#pane-ai'),
      migration: this.querySelector('#pane-migration')
    };
    Object.entries(panes).forEach(([key, pane]) => {
      if (pane) pane.style.display = tabName === key ? 'block' : 'none';
    });

    if (tabName === 'user') {
      this.syncUserSettingsUi();
    } else if (tabName === 'ai') {
      this.loadAiSettings();
    }
  }

  async loadAiSettings() {
    const statusEl = this.querySelector('#ai-settings-status');
    try {
      const data = await api.getAiSettings();
      this._aiDefaults = {
        defaultModel: data.defaultModel || 'gemini-3.5-flash-lite',
        defaultPrompt: data.defaultPrompt || '',
        availableModels: Array.isArray(data.availableModels) ? data.availableModels : []
      };
      this.populateAiModelSelect(this._aiDefaults.availableModels, data.model);
      const promptInput = this.querySelector('#ai-prompt-input');
      if (promptInput) {
        promptInput.value = data.prompt || this._aiDefaults.defaultPrompt;
      }
      this.updateAiKeyStatusUi(data);
      if (statusEl && statusEl.classList.contains('error')) {
        this.setBannerStatus('#ai-settings-status', '', '');
      }
    } catch (err) {
      this.setBannerStatus('#ai-settings-status', 'error', `❌ AI 설정 불러오기 실패: ${err.message}`);
    }
  }

  populateAiModelSelect(models, currentModel) {
    const select = this.querySelector('#ai-model-select');
    const customInput = this.querySelector('#ai-model-custom');
    if (!select) return;

    const list = Array.isArray(models) && models.length > 0
      ? models
      : [{ id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (기본값)' }];

    select.innerHTML = [
      ...list.map((m) => `<option value="${this.escape(m.id)}">${this.escape(m.label || m.id)}</option>`),
      '<option value="__custom__">직접 입력...</option>'
    ].join('');

    const target = String(currentModel || '').trim() || list[0].id;
    if (list.some((m) => m.id === target)) {
      select.value = target;
      if (customInput) customInput.value = '';
    } else {
      select.value = '__custom__';
      if (customInput) customInput.value = target;
    }
    this.syncAiModelCustomInput();
  }

  syncAiModelCustomInput() {
    const select = this.querySelector('#ai-model-select');
    const customInput = this.querySelector('#ai-model-custom');
    if (!select || !customInput) return;
    const isCustom = select.value === '__custom__';
    customInput.style.display = isCustom ? 'block' : 'none';
    customInput.required = isCustom;
  }

  updateAiStudioLinkVisibility({ hasConnectionError = false } = {}) {
    const link = this.querySelector('.ai-studio-link');
    if (!link) return;
    link.style.display = (!this._hasStoredAiKey || Boolean(hasConnectionError)) ? 'inline-flex' : 'none';
  }

  setAiKeyVisibility(visible) {
    const show = Boolean(visible);
    const input = this.querySelector('#ai-api-key-input');
    const btn = this.querySelector('#btn-toggle-ai-key-vis');
    if (input) input.type = show ? 'text' : 'password';
    if (btn) {
      btn.classList.toggle('is-visible', show);
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      const eyeIcon = btn.querySelector('.icon-eye');
      const eyeOffIcon = btn.querySelector('.icon-eye-off');
      if (eyeIcon) eyeIcon.style.display = show ? 'none' : 'block';
      if (eyeOffIcon) eyeOffIcon.style.display = show ? 'block' : 'none';
    }
  }

  updateAiKeyStatusUi(data) {
    const keyInput = this.querySelector('#ai-api-key-input');
    const hintEl = this.querySelector('#ai-key-hint');

    this._hasStoredAiKey = Boolean(data?.hasApiKey);
    if (keyInput) {
      keyInput.value = '';
      keyInput.placeholder = this._hasStoredAiKey
        ? `저장된 키: ${data.apiKeyMasked}`
        : 'Gemini API Key 입력';
      keyInput.title = this._hasStoredAiKey
        ? `현재 저장된 키: ${data.apiKeyMasked} (변경할 때만 새로 입력하세요)`
        : 'Gemini API Key 입력';
    }
    if (hintEl) {
      hintEl.textContent = this._hasStoredAiKey
        ? `현재 저장된 키(${data.apiKeyMasked})가 사용 중입니다. 변경할 때만 새로 입력하세요.`
        : 'API Key는 서버에 안전하게 저장되며 브라우저로 다시 노출되지 않습니다.';
    }
    this.updateAiStudioLinkVisibility({ hasConnectionError: false });
    this.setAiKeyVisibility(false);
  }

  getSelectedAiModel() {
    const select = this.querySelector('#ai-model-select');
    const customInput = this.querySelector('#ai-model-custom');
    const isCustom = select?.value === '__custom__';
    const model = isCustom ? (customInput?.value?.trim() || '') : (select?.value || '');
    return { isCustom, model, customInput };
  }

  async handleSaveAiSettings() {
    const saveBtn = this.querySelector('#btn-ai-settings-save');
    const keyInput = this.querySelector('#ai-api-key-input');
    const promptInput = this.querySelector('#ai-prompt-input');

    const rawKey = keyInput?.value?.trim() || '';
    const { isCustom, model, customInput } = this.getSelectedAiModel();
    const prompt = promptInput?.value || '';

    if (isCustom && !model) {
      this.setBannerStatus('#ai-settings-status', 'error', '❌ 사용할 Gemini 모델 이름을 입력해 주세요.');
      customInput?.focus();
      return;
    }

    if (saveBtn) saveBtn.disabled = true;
    this.setBannerStatus('#ai-settings-status', 'info', 'AI 설정을 저장하는 중...');

    try {
      const payload = { model, prompt };
      if (rawKey) payload.apiKey = rawKey;
      const res = await api.saveAiSettings(payload);
      this.updateAiKeyStatusUi(res);
      if (promptInput && res.prompt) promptInput.value = res.prompt;
      this.setBannerStatus('#ai-settings-status', 'success', `✓ ${res.message || 'AI 설정이 저장되었습니다.'}`);
    } catch (err) {
      this.setBannerStatus('#ai-settings-status', 'error', `❌ 저장 실패: ${err.message}`);
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  async handleResetAiSettings() {
    if (!confirm('저장된 Gemini API Key를 비우고 기본 모델로 초기화하시겠습니까?')) return;
    const resetBtn = this.querySelector('#btn-ai-settings-reset');
    const saveBtn = this.querySelector('#btn-ai-settings-save');
    const promptInput = this.querySelector('#ai-prompt-input');
    const defaults = this._aiDefaults || { defaultModel: 'gemini-3.5-flash-lite', defaultPrompt: '', availableModels: [] };

    if (resetBtn) resetBtn.disabled = true;
    if (saveBtn) saveBtn.disabled = true;
    this.setBannerStatus('#ai-settings-status', 'info', 'AI 설정을 초기화하는 중...');

    try {
      const res = await api.saveAiSettings({
        clearApiKey: true,
        model: defaults.defaultModel,
        prompt: defaults.defaultPrompt
      });
      const models = Array.isArray(res.availableModels) ? res.availableModels : defaults.availableModels;
      const defaultModel = res.defaultModel || defaults.defaultModel;
      const defaultPrompt = res.defaultPrompt || defaults.defaultPrompt || '';
      this._aiDefaults = { defaultModel, defaultPrompt, availableModels: models };
      this.populateAiModelSelect(models, res.model || defaultModel);
      if (promptInput) promptInput.value = res.prompt || defaultPrompt;
      this.updateAiKeyStatusUi(res);
      this.setBannerStatus('#ai-settings-status', 'success', '✓ API Key가 비워지고 기본 모델로 초기화되었습니다.');
    } catch (err) {
      this.setBannerStatus('#ai-settings-status', 'error', `❌ 초기화 실패: ${err.message}`);
    } finally {
      if (resetBtn) resetBtn.disabled = false;
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  async handleTestAiConnection() {
    const testBtn = this.querySelector('#btn-ai-test-connection');
    const keyInput = this.querySelector('#ai-api-key-input');

    const rawKey = keyInput?.value?.trim() || '';
    const { isCustom, model, customInput } = this.getSelectedAiModel();

    if (isCustom && !model) {
      this.setBannerStatus('#ai-settings-status', 'error', '❌ 테스트할 Gemini 모델 이름을 입력해 주세요.');
      customInput?.focus();
      return;
    }

    if (testBtn) testBtn.disabled = true;
    this.setBannerStatus('#ai-settings-status', 'info', 'AI 서버 연결을 테스트하는 중...');

    try {
      const payload = { model };
      if (rawKey) payload.apiKey = rawKey;
      const res = await api.testAiConnection(payload);
      this.updateAiStudioLinkVisibility({ hasConnectionError: false });
      const latencyText = Number.isFinite(res?.latencyMs) ? ` (${res.latencyMs}ms)` : '';
      this.setBannerStatus('#ai-settings-status', 'success', `✓ ${res?.message || 'AI 서버 연결에 성공했습니다.'}${latencyText}`);
    } catch (err) {
      this.updateAiStudioLinkVisibility({ hasConnectionError: true });
      this.setBannerStatus('#ai-settings-status', 'error', `❌ 연결 테스트 실패: ${err.message}`);
    } finally {
      if (testBtn) testBtn.disabled = false;
    }
  }

  /**
   * Parse CSV text into expense items, restoring installment metadata (installment_group, installment_total_price).
   */
  parseCsv(csvText) {
    return parseCsvToItems(csvText);
  }

  setOptions(optionsList) {
    this.options = optionsList;
    this.renderOptionsList();
  }

  getOptionCategoryDefs() {
    return [
      { key: 'Currency', icon: '💱', label: 'Currency (통화)', match: (c) => c === 'currency' || c === 'country' },
      { key: 'Kind', icon: '🏷️', label: 'Kind (분류)', match: (c) => c === 'kind' },
      { key: 'Method', icon: '💳', label: 'Method (결제수단)', match: (c) => c === 'method' },
      { key: 'Owner', icon: '👤', label: 'Owner (소유자)', match: (c) => c === 'owner' }
    ];
  }

  getCategoryItemsSorted(categoryKey) {
    const cat = this.getOptionCategoryDefs().find((c) => c.key === categoryKey);
    if (!cat) return [];
    return this.options
      .filter((o) => o.category && cat.match(o.category.toLowerCase()))
      .sort((a, b) => {
        const orderA = Number(a?.sort_order) > 0 ? Number(a.sort_order) : Number.MAX_SAFE_INTEGER;
        const orderB = Number(b?.sort_order) > 0 ? Number(b.sort_order) : Number.MAX_SAFE_INTEGER;
        if (orderA !== orderB) return orderA - orderB;
        return String(a?.option || '').localeCompare(String(b?.option || ''));
      });
  }

  commitCategoryReorder(categoryKey, reorderedItems) {
    if (!Array.isArray(reorderedItems) || reorderedItems.length === 0) return;
    const orderMap = new Map();
    const updates = [];
    reorderedItems.forEach((item, idx) => {
      const nextOrder = idx + 1;
      orderMap.set(item.id, nextOrder);
      if (Number(item.sort_order) !== nextOrder) {
        updates.push({ id: item.id, sort_order: nextOrder });
      }
    });
    if (updates.length === 0) return;

    this.options = this.options.map((o) => (
      orderMap.has(o.id) ? { ...o, sort_order: orderMap.get(o.id) } : o
    ));
    this.renderOptionsList();

    this.dispatchEvent(new CustomEvent('reorder-options', {
      bubbles: true,
      composed: true,
      detail: { category: categoryKey, updates }
    }));
  }

  moveOption(categoryKey, optionId, direction) {
    const items = this.getCategoryItemsSorted(categoryKey);
    const idx = items.findIndex((o) => o.id === optionId);
    if (idx === -1) return;
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= items.length) return;

    const reordered = [...items];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    this.commitCategoryReorder(categoryKey, reordered);
  }

  reorderOptionByDrag(categoryKey, draggedId, targetId) {
    if (!draggedId || !targetId || draggedId === targetId) return;
    const items = this.getCategoryItemsSorted(categoryKey);
    const fromIdx = items.findIndex((o) => o.id === draggedId);
    const toIdx = items.findIndex((o) => o.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;

    const reordered = [...items];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    this.commitCategoryReorder(categoryKey, reordered);
  }

  setupOptionReorderingDragDrop() {
    const container = this.querySelector('#options-container');
    if (!container) return;

    let dragState = null;

    container.addEventListener('dragstart', (e) => {
      const chip = e.target.closest('.option-chip[data-option-id]');
      if (!chip) return;
      dragState = {
        id: chip.dataset.optionId,
        category: chip.dataset.optionCategory
      };
      chip.classList.add('is-dragging');
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragState.id);
      }
    });

    container.addEventListener('dragover', (e) => {
      if (!dragState) return;
      const chip = e.target.closest('.option-chip[data-option-id]');
      if (!chip || chip.dataset.optionCategory !== dragState.category || chip.dataset.optionId === dragState.id) {
        return;
      }
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      container.querySelectorAll('.option-chip.is-drag-over').forEach((el) => {
        if (el !== chip) el.classList.remove('is-drag-over');
      });
      chip.classList.add('is-drag-over');
    });

    container.addEventListener('dragleave', (e) => {
      const chip = e.target.closest('.option-chip[data-option-id]');
      if (chip && !chip.contains(e.relatedTarget)) {
        chip.classList.remove('is-drag-over');
      }
    });

    container.addEventListener('drop', (e) => {
      if (!dragState) return;
      const chip = e.target.closest('.option-chip[data-option-id]');
      container.querySelectorAll('.option-chip.is-drag-over').forEach((el) => el.classList.remove('is-drag-over'));
      if (!chip || chip.dataset.optionCategory !== dragState.category) return;
      e.preventDefault();
      this.reorderOptionByDrag(dragState.category, dragState.id, chip.dataset.optionId);
      dragState = null;
    });

    container.addEventListener('dragend', () => {
      dragState = null;
      container.querySelectorAll('.option-chip.is-dragging, .option-chip.is-drag-over').forEach((el) => {
        el.classList.remove('is-dragging', 'is-drag-over');
      });
    });
  }

  renderOptionsList() {
    const container = this.querySelector('#options-container');
    if (!container) return;

    const categories = this.getOptionCategoryDefs();

    container.innerHTML = categories.map((cat) => {
      const itemsInCat = this.getCategoryItemsSorted(cat.key);
      return `
        <div class="option-category-block ai-section-card">
          <div class="ai-section-header">
            <h4 class="category-title ai-section-title">${cat.icon} ${cat.label}</h4>
            <span class="ai-section-badge">${itemsInCat.length}개</span>
          </div>
          <div class="option-chips">
            ${itemsInCat.map((o, idx) => `
              <span class="option-chip${idx === 0 ? ' is-default' : ''}" draggable="true" data-option-id="${o.id}" data-option-category="${cat.key}">
                ${idx === 0 ? '<span class="chip-default-badge" title="추가창 기본값">기본</span>' : ''}
                <span class="chip-label">${this.escape(o.option)}</span>
                <span class="chip-actions">
                  <button type="button" class="chip-move-btn" data-move-option-id="${o.id}" data-move-dir="-1" data-move-category="${cat.key}" aria-label="${this.escape(o.option)} 앞으로 이동" title="앞으로 이동"${idx === 0 ? ' disabled' : ''}>◀</button>
                  <button type="button" class="chip-move-btn" data-move-option-id="${o.id}" data-move-dir="1" data-move-category="${cat.key}" aria-label="${this.escape(o.option)} 뒤로 이동" title="뒤로 이동"${idx === itemsInCat.length - 1 ? ' disabled' : ''}>▶</button>
                  <button type="button" class="chip-delete" data-delete-option-id="${o.id}" data-option-name="${this.escape(o.option)}" aria-label="${this.escape(o.option)} 삭제" title="삭제">&times;</button>
                </span>
              </span>
            `).join('')}
            ${itemsInCat.length === 0 ? '<span class="empty-note">항목 없음</span>' : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  async handleClearExpenses() {
    const total = await api.getItemCount();
    if (total === 0) {
      alert('삭제할 지출 내역이 없습니다.');
      return;
    }

    const isConfirmed = confirm(
      `⚠️ [지출 내역 전체 삭제]\n\n현재 등록된 모든 지출 내역(총 ${total.toLocaleString()}건)이 영구적으로 삭제됩니다.\n\n* 카테고리 옵션(통화, 분류, 결제수단, 소유자)은 그대로 유지됩니다.\n* 삭제된 데이터는 복구할 수 없습니다.\n\n정말 모든 지출 내역을 삭제하시겠습니까?`
    );
    if (!isConfirmed) return;

    try {
      this.setBannerStatus('#reset-status-feedback', 'info', '지출 내역 삭제 중...');
      const res = await api.resetData('clear_items');
      this.setBannerStatus('#reset-status-feedback', 'success', `✓ ${res.message || '모든 지출 내역이 삭제되었습니다.'}`);

      this.dispatchEvent(new CustomEvent('data-reset', {
        bubbles: true,
        composed: true,
        detail: { mode: 'clear_items', deletedCount: res.deletedCount }
      }));
    } catch (err) {
      this.setBannerStatus('#reset-status-feedback', 'error', `삭제 실패: ${err.message}`);
    }
  }

  async handleResetAllData() {
    const total = await api.getItemCount();
    const promptText = prompt(
      `🚨 [위험: 전체 데이터 공장 초기화]\n\n1. 모든 지출 내역(총 ${total.toLocaleString()}건)이 영구 삭제됩니다.\n2. 추가한 모든 카테고리 옵션이 삭제되고 기본값으로 복원됩니다.\n\n정말 초기화하시려면 아래에 "초기화"를 정확히 입력하세요:`
    );

    if (promptText === null) return;
    if (promptText.trim() !== '초기화') {
      alert('입력값이 일치하지 않아 데이터 초기화가 취소되었습니다.');
      return;
    }

    try {
      this.setBannerStatus('#reset-status-feedback', 'info', '전체 데이터 초기화 실행 중...');
      const res = await api.resetData('reset_all');
      this.setBannerStatus('#reset-status-feedback', 'success', `✓ ${res.message || '전체 데이터가 초기화되었습니다.'}`);

      const options = await api.getOptions();
      store.setOptions(options);
      this.options = options;
      this.renderOptionsList();

      this.dispatchEvent(new CustomEvent('data-reset', {
        bubbles: true,
        composed: true,
        detail: { mode: 'reset_all', deletedCount: res.deletedCount }
      }));
    } catch (err) {
      this.setBannerStatus('#reset-status-feedback', 'error', `초기화 실패: ${err.message}`);
    }
  }

  escape(str) {
    return escapeHtml(str);
  }

  open(syncStore = true, initialTab = null) {
    this.renderOptionsList();
    this.syncUserSettingsUi();
    if (initialTab) {
      this.switchTab(initialTab);
    } else if (this.activeTab === 'ai') {
      this.loadAiSettings();
    }
    this.classList.add('open');
    if (syncStore && !store.getState().isOptionsOpen) {
      store.openOptionsModal();
    }
  }

  close(syncStore = true) {
    this.classList.remove('open');
    if (syncStore && store.getState().isOptionsOpen) {
      store.closeOptionsModal();
    }
  }
}

customElements.define('expense-options', ExpenseOptions);
