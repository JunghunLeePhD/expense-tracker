import { api, parsePrice, exportDb, getTodayLocalDate, sanitizeOptionValue } from '../api.js';
import { store } from '../store.js';

/**
 * <expense-options>
 * Manage category options (Country, Kind, Method, Owner) & Legacy Data Migration.
 * Subscribes autonomously to the reactive store.
 */
export class ExpenseOptions extends HTMLElement {
  constructor() {
    super();
    this.options = [];
    this.activeTab = 'categories'; // 'categories' | 'ai' | 'migration' | 'reset'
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
            <button type="button" class="btn-modal-tab" data-tab="migration" role="tab" aria-selected="false" aria-label="마이그레이션 & 백업" title="마이그레이션 & 백업"><span class="tab-icon" aria-hidden="true">📦</span><span class="tab-text">백업·이관</span></button>
            <button type="button" class="btn-modal-tab btn-modal-tab-danger" data-tab="reset" role="tab" aria-selected="false" aria-label="초기화" title="초기화"><span class="tab-icon" aria-hidden="true">⚠️</span><span class="tab-text">초기화</span></button>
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

          <!-- Tab 3: Legacy Migration -->
          <div class="tab-pane" id="pane-migration" style="display: none;">
            <div class="migration-container">
              <!-- Drag & Drop SQLite DB Migration Card -->
              <div class="migration-card ai-section-card migration-dropzone-card">
                <div class="ai-section-header">
                  <span class="ai-section-title">📂 데이터 가져오기 (Import &amp; Migration)</span>
                  <span class="ai-section-badge">SQLite · CSV</span>
                </div>

                <div class="migration-dropzone" id="db-dropzone">
                  <input type="file" id="db-file-input" accept=".sqlite,.db,.db3,.sqlite3,.csv" class="dropzone-hidden-input" />
                  
                  <!-- Prompt state -->
                  <div class="dropzone-content" id="dropzone-prompt">
                    <div class="dropzone-icon">🗄️</div>
                    <h4 class="dropzone-title">SQLite DB 파일을 여기에 끌어다 놓으세요</h4>
                    <p class="dropzone-subtitle"><code>.db</code>, <code>.sqlite</code> 파일을 드롭하거나 <span class="dropzone-browse-link">파일 선택</span>을 클릭하세요</p>
                    <div class="dropzone-badge-list">
                      <span class="badge-tag">SQLite (.sqlite / .db)</span>
                      <span class="badge-tag">CSV 내보내기 파일 (.csv)</span>
                    </div>
                  </div>

                  <!-- File Selected Preview State -->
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

                <!-- Dropzone Action Button -->
                <div class="dropzone-actions" id="dropzone-actions" style="display: none;">
                  <button type="button" class="btn btn-primary btn-run-migration" id="btn-run-dropzone-migration">
                    🚀 마이그레이션 실행 (Migrate Now)
                  </button>
                </div>

                <!-- Progress and Status feedback -->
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

            </div>
          </div>

          <!-- Tab 4: Data Initialization / Danger Zone -->
          <div class="tab-pane" id="pane-reset" style="display: none;">
            <div class="migration-container">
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

          <!-- Tab 5: User Settings (Theme & Layout Mode) -->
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

    // Store subscriptions
    this._unsubs.push(
      store.subscribe('options', (options) => {
        this.options = options || [];
        this.renderOptionsList();
      })
    );

    this._unsubs.push(
      store.subscribe('isOptionsOpen', (isOpen) => {
        if (isOpen) {
          this.open(false);
        } else {
          this.close(false);
        }
      })
    );

    this._unsubs.push(store.subscribe('themePreference', () => this.syncUserSettingsUi()));
    this._unsubs.push(store.subscribe('activeTheme', () => this.syncUserSettingsUi()));
  }

  disconnectedCallback() {
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  bindEvents() {
    // Close modal
    this.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'close') {
        this.close();
      }

      // Tab navigation
      const tabBtn = e.target.closest('.btn-modal-tab');
      if (tabBtn) {
        const tab = tabBtn.dataset.tab;
        this.switchTab(tab);
        return;
      }

      // Delete option (with defensive checks against invalid / NaN IDs)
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

    // Add option form (disallow spaces in new option names)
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
      if (!e?.isComposing) {
        stripOptionInputSpaces();
      }
    });
    newOptInput?.addEventListener('compositionend', () => {
      stripOptionInputSpaces();
    });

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

    // Setup Drag & Drop Zone for SQLite DB
    this.setupDropzone();

    // Export DB and CSV from modal
    this.querySelector('#btn-export-db-modal')?.addEventListener('click', () => {
      exportDb();
    });
    this.querySelector('#btn-export-csv-modal')?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('export-csv', { bubbles: true, composed: true }));
    });

    // Clear Expenses and Reset Data triggers
    this.querySelector('#btn-clear-expenses')?.addEventListener('click', () => this.handleClearExpenses());
    this.querySelector('#btn-reset-all-data')?.addEventListener('click', () => this.handleResetAllData());

    // Gemini AI Settings triggers
    this.querySelector('#ai-settings-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      this.handleSaveAiSettings();
    });
    this.querySelector('#ai-model-select')?.addEventListener('change', () => {
      this.syncAiModelCustomInput();
    });
    this.querySelector('#btn-toggle-ai-key-vis')?.addEventListener('click', () => {
      const input = this.querySelector('#ai-api-key-input');
      if (!input) return;
      const show = input.type === 'password';
      this.setAiKeyVisibility(show);
    });
    this.querySelector('#btn-ai-test-connection')?.addEventListener('click', () => {
      this.handleTestAiConnection();
    });
    this.querySelector('#btn-ai-settings-reset')?.addEventListener('click', () => {
      this.handleResetAiSettings();
    });
    this.querySelector('#btn-toggle-ai-prompt')?.addEventListener('click', () => {
      this.setAiPromptExpanded(!this.isPromptExpanded);
    });

    // User Settings triggers (Theme & Pilot Layout Mode)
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
    const statusEl = this.querySelector('#user-settings-status');
    if (!statusEl) return;
    statusEl.className = 'migration-status success';
    statusEl.textContent = message;
  }

  setAiPromptExpanded(expanded) {
    this.isPromptExpanded = Boolean(expanded);
    const details = this.querySelector('#ai-prompt-details');
    const toggleBtn = this.querySelector('#btn-toggle-ai-prompt');
    if (details) {
      details.style.display = this.isPromptExpanded ? 'flex' : 'none';
    }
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

    // Click anywhere on dropzone to open file picker (unless clicking action/remove buttons)
    dropzone.addEventListener('click', (e) => {
      if (e.target.closest('#btn-remove-preview') || e.target.closest('#btn-run-dropzone-migration')) {
        return;
      }
      fileInput.click();
    });

    fileInput.addEventListener('change', () => {
      if (fileInput.files && fileInput.files.length > 0) {
        this.handleSelectedFile(fileInput.files[0], false);
      }
    });

    // Drag & Drop event handling
    ['dragenter', 'dragover'].forEach(evtName => {
      dropzone.addEventListener(evtName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('drag-active');
      });
    });

    ['dragleave', 'dragend'].forEach(evtName => {
      dropzone.addEventListener(evtName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('drag-active');
      });
    });

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('drag-active');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        this.handleSelectedFile(file, true);
      }
    });

    // Remove preview button
    removeBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.clearSelectedFile();
    });

    // Run migration button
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
    const statusDiv = this.querySelector('#dropzone-migration-status');
    const nameEl = this.querySelector('#preview-file-name');
    const sizeEl = this.querySelector('#preview-file-size');
    const typeEl = this.querySelector('#preview-file-type');
    const iconEl = this.querySelector('#preview-file-icon');

    if (prompt) prompt.style.display = 'none';
    if (preview) preview.style.display = 'flex';
    if (actions) actions.style.display = 'block';
    if (statusDiv) {
      statusDiv.className = 'migration-status';
      statusDiv.textContent = '';
    }

    if (nameEl) nameEl.textContent = file.name;
    if (sizeEl) sizeEl.textContent = this.formatSize(file.size);

    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith('.csv')) {
      if (iconEl) iconEl.textContent = '📄';
      if (typeEl) typeEl.textContent = 'CSV 파일';
    } else if (lowerName.endsWith('.sqlite') || lowerName.endsWith('.db') || lowerName.endsWith('.db3') || lowerName.endsWith('.sqlite3')) {
      if (iconEl) iconEl.textContent = '🗄️';
      if (typeEl) typeEl.textContent = 'SQLite 데이터베이스';
    } else {
      if (iconEl) iconEl.textContent = '🗃️';
      if (typeEl) typeEl.textContent = '데이터베이스 파일';
    }

    if (autoRun) {
      this.runDroppedFileMigration();
    }
  }

  clearSelectedFile() {
    this.selectedFile = null;
    const fileInput = this.querySelector('#db-file-input');
    if (fileInput) fileInput.value = '';

    const prompt = this.querySelector('#dropzone-prompt');
    const preview = this.querySelector('#dropzone-file-preview');
    const actions = this.querySelector('#dropzone-actions');
    const statusDiv = this.querySelector('#dropzone-migration-status');
    const progress = this.querySelector('#dropzone-progress-bar');

    if (prompt) prompt.style.display = 'block';
    if (preview) preview.style.display = 'none';
    if (actions) actions.style.display = 'none';
    if (progress) progress.style.display = 'none';
    if (statusDiv) {
      statusDiv.className = 'migration-status';
      statusDiv.textContent = '';
    }
  }

  formatSize(bytes) {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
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

    statusDiv.className = 'migration-status info';
    statusDiv.textContent = '데이터베이스 업로드 및 마이그레이션 실행 중...';

    try {
      const lowerName = file.name.toLowerCase();
      let result;

      if (lowerName.endsWith('.csv')) {
        const text = await file.text();
        const items = this.parseCsv(text);
        if (items.length === 0) {
          throw new Error('CSV 파일에서 유효한 지출 항목을 찾을 수 없습니다.');
        }
        const optionsMap = new Map();
        for (const it of items) {
          const curr = it.currency || it.country;
          if (curr && curr.trim()) optionsMap.set(`Currency:${curr.trim()}`, { category: 'Currency', option: curr.trim() });
          if (it.kind && it.kind.trim()) optionsMap.set(`Kind:${it.kind.trim()}`, { category: 'Kind', option: it.kind.trim() });
          if (it.method && it.method.trim()) optionsMap.set(`Method:${it.method.trim()}`, { category: 'Method', option: it.method.trim() });
          if (it.owner && it.owner.trim()) optionsMap.set(`Owner:${it.owner.trim()}`, { category: 'Owner', option: it.owner.trim() });
        }
        const options = Array.from(optionsMap.values());
        result = await api.importLegacyData({ items, options });
      } else {
        // SQLite DB migration (Default)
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

      // Dispatch event to refresh app items & options
      this.dispatchEvent(new CustomEvent('migration-completed', { bubbles: true, composed: true }));
    } catch (err) {
      statusDiv.className = 'migration-status error';
      statusDiv.textContent = `❌ 마이그레이션 실패: ${err.message}`;
    } finally {
      if (progressBar) progressBar.style.display = 'none';
      if (runBtn) runBtn.disabled = false;
      if (removeBtn) removeBtn.disabled = false;
    }
  }

  switchTab(tabName) {
    this.activeTab = tabName;
    this.querySelectorAll('.btn-modal-tab').forEach(btn => {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    const panes = {
      categories: this.querySelector('#pane-categories'),
      user: this.querySelector('#pane-user'),
      ai: this.querySelector('#pane-ai'),
      migration: this.querySelector('#pane-migration'),
      reset: this.querySelector('#pane-reset')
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
        statusEl.className = 'migration-status';
        statusEl.textContent = '';
      }
    } catch (err) {
      if (statusEl) {
        statusEl.className = 'migration-status error';
        statusEl.textContent = `❌ AI 설정 불러오기 실패: ${err.message}`;
      }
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
      ...list.map(m => `<option value="${this.escape(m.id)}">${this.escape(m.label || m.id)}</option>`),
      '<option value="__custom__">직접 입력...</option>'
    ].join('');

    const target = String(currentModel || '').trim() || list[0].id;
    const isListed = list.some(m => m.id === target);
    if (isListed) {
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
    const shouldShow = !this._hasStoredAiKey || Boolean(hasConnectionError);
    link.style.display = shouldShow ? 'inline-flex' : 'none';
  }

  setAiKeyVisibility(visible) {
    const show = Boolean(visible);
    const input = this.querySelector('#ai-api-key-input');
    const btn = this.querySelector('#btn-toggle-ai-key-vis');
    if (input) {
      input.type = show ? 'text' : 'password';
    }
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

  async handleSaveAiSettings() {
    const statusEl = this.querySelector('#ai-settings-status');
    const saveBtn = this.querySelector('#btn-ai-settings-save');
    const keyInput = this.querySelector('#ai-api-key-input');
    const select = this.querySelector('#ai-model-select');
    const customInput = this.querySelector('#ai-model-custom');
    const promptInput = this.querySelector('#ai-prompt-input');

    const rawKey = keyInput?.value?.trim() || '';
    const model = select?.value === '__custom__'
      ? (customInput?.value?.trim() || '')
      : (select?.value || '');
    const prompt = promptInput?.value || '';

    if (select?.value === '__custom__' && !model) {
      if (statusEl) {
        statusEl.className = 'migration-status error';
        statusEl.textContent = '❌ 사용할 Gemini 모델 이름을 입력해 주세요.';
      }
      customInput?.focus();
      return;
    }

    if (saveBtn) saveBtn.disabled = true;
    if (statusEl) {
      statusEl.className = 'migration-status info';
      statusEl.textContent = 'AI 설정을 저장하는 중...';
    }

    try {
      const payload = { model, prompt };
      if (rawKey) {
        payload.apiKey = rawKey;
      }
      const res = await api.saveAiSettings(payload);
      this.updateAiKeyStatusUi(res);
      if (promptInput && res.prompt) {
        promptInput.value = res.prompt;
      }
      if (statusEl) {
        statusEl.className = 'migration-status success';
        statusEl.textContent = `✓ ${res.message || 'AI 설정이 저장되었습니다.'}`;
      }
    } catch (err) {
      if (statusEl) {
        statusEl.className = 'migration-status error';
        statusEl.textContent = `❌ 저장 실패: ${err.message}`;
      }
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  async handleResetAiSettings() {
    if (!confirm('저장된 Gemini API Key를 비우고 기본 모델로 초기화하시겠습니까?')) return;
    const statusEl = this.querySelector('#ai-settings-status');
    const resetBtn = this.querySelector('#btn-ai-settings-reset');
    const saveBtn = this.querySelector('#btn-ai-settings-save');
    const promptInput = this.querySelector('#ai-prompt-input');
    const defaults = this._aiDefaults || { defaultModel: 'gemini-3.5-flash-lite', defaultPrompt: '', availableModels: [] };

    if (resetBtn) resetBtn.disabled = true;
    if (saveBtn) saveBtn.disabled = true;
    if (statusEl) {
      statusEl.className = 'migration-status info';
      statusEl.textContent = 'AI 설정을 초기화하는 중...';
    }

    try {
      const res = await api.saveAiSettings({
        clearApiKey: true,
        model: defaults.defaultModel,
        prompt: defaults.defaultPrompt
      });
      const models = Array.isArray(res.availableModels) ? res.availableModels : defaults.availableModels;
      const defaultModel = res.defaultModel || defaults.defaultModel;
      const defaultPrompt = res.defaultPrompt || defaults.defaultPrompt || '';
      this._aiDefaults = {
        defaultModel,
        defaultPrompt,
        availableModels: models
      };
      this.populateAiModelSelect(models, res.model || defaultModel);
      if (promptInput) {
        promptInput.value = res.prompt || defaultPrompt;
      }
      this.updateAiKeyStatusUi(res);
      if (statusEl) {
        statusEl.className = 'migration-status success';
        statusEl.textContent = '✓ API Key가 비워지고 기본 모델로 초기화되었습니다.';
      }
    } catch (err) {
      if (statusEl) {
        statusEl.className = 'migration-status error';
        statusEl.textContent = `❌ 초기화 실패: ${err.message}`;
      }
    } finally {
      if (resetBtn) resetBtn.disabled = false;
      if (saveBtn) saveBtn.disabled = false;
    }
  }

  async handleTestAiConnection() {
    const statusEl = this.querySelector('#ai-settings-status');
    const testBtn = this.querySelector('#btn-ai-test-connection');
    const keyInput = this.querySelector('#ai-api-key-input');
    const select = this.querySelector('#ai-model-select');
    const customInput = this.querySelector('#ai-model-custom');

    const rawKey = keyInput?.value?.trim() || '';
    const model = select?.value === '__custom__'
      ? (customInput?.value?.trim() || '')
      : (select?.value || '');

    if (select?.value === '__custom__' && !model) {
      if (statusEl) {
        statusEl.className = 'migration-status error';
        statusEl.textContent = '❌ 테스트할 Gemini 모델 이름을 입력해 주세요.';
      }
      customInput?.focus();
      return;
    }

    if (testBtn) testBtn.disabled = true;
    if (statusEl) {
      statusEl.className = 'migration-status info';
      statusEl.textContent = 'AI 서버 연결을 테스트하는 중...';
    }

    try {
      const payload = { model };
      if (rawKey) {
        payload.apiKey = rawKey;
      }
      const res = await api.testAiConnection(payload);
      this.updateAiStudioLinkVisibility({ hasConnectionError: false });
      if (statusEl) {
        const latencyText = Number.isFinite(res?.latencyMs) ? ` (${res.latencyMs}ms)` : '';
        statusEl.className = 'migration-status success';
        statusEl.textContent = `✓ ${res?.message || 'AI 서버 연결에 성공했습니다.'}${latencyText}`;
      }
    } catch (err) {
      this.updateAiStudioLinkVisibility({ hasConnectionError: true });
      if (statusEl) {
        statusEl.className = 'migration-status error';
        statusEl.textContent = `❌ 연결 테스트 실패: ${err.message}`;
      }
    } finally {
      if (testBtn) testBtn.disabled = false;
    }
  }

  async handleCsvMigration() {
    const fileInput = this.querySelector('#legacy-csv-input');
    const statusDiv = this.querySelector('#csv-migration-status');
    const btn = this.querySelector('#btn-run-csv-migration');

    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
      alert('가져올 CSV 파일을 선택해 주세요.');
      return;
    }

    const file = fileInput.files[0];
    btn.disabled = true;
    statusDiv.className = 'migration-status info';
    statusDiv.textContent = 'CSV 파일 읽는 중...';

    try {
      const text = await file.text();
      const items = this.parseCsv(text);

      if (items.length === 0) {
        throw new Error('CSV 파일에서 유효한 지출 항목을 찾을 수 없습니다.');
      }

      statusDiv.textContent = `서버로 ${items.length}개 항목 전송 중...`;

      // Harvest distinct options from CSV items to register any custom categories/owners
      const optionsMap = new Map();
      for (const it of items) {
        const curr = it.currency || it.country;
        if (curr && curr.trim()) optionsMap.set(`Currency:${curr.trim()}`, { category: 'Currency', option: curr.trim() });
        if (it.kind && it.kind.trim()) optionsMap.set(`Kind:${it.kind.trim()}`, { category: 'Kind', option: it.kind.trim() });
        if (it.method && it.method.trim()) optionsMap.set(`Method:${it.method.trim()}`, { category: 'Method', option: it.method.trim() });
        if (it.owner && it.owner.trim()) optionsMap.set(`Owner:${it.owner.trim()}`, { category: 'Owner', option: it.owner.trim() });
      }
      const options = Array.from(optionsMap.values());

      const result = await api.importLegacyData({ items, options });

      statusDiv.className = 'migration-status success';
      statusDiv.textContent = `✓ CSV 가져오기 완료! 지출 내역 ${result.itemsMigrated || items.length}건, 옵션 ${result.optionsMigrated || 0}건을 가져왔습니다.`;
      fileInput.value = '';

      // Dispatch event to refresh app data
      this.dispatchEvent(new CustomEvent('migration-completed', { bubbles: true, composed: true }));
    } catch (err) {
      statusDiv.className = 'migration-status error';
      statusDiv.textContent = `❌ 오류: ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  }

  parseCsv(csvText) {
    const lines = csvText.split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length < 2) return [];

    // Parse header row
    const parseRow = (str) => {
      const row = [];
      let current = '';
      let insideQuotes = false;
      for (let i = 0; i < str.length; i++) {
        const char = str[i];
        if (char === '"') {
          if (insideQuotes && str[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            insideQuotes = !insideQuotes;
          }
        } else if (char === ',' && !insideQuotes) {
          row.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      row.push(current.trim());
      return row;
    };

    const header = parseRow(lines[0]).map(h => h.replace(/^\uFEFF/, '').toLowerCase());
    const findIndex = (keys) => {
      const exact = header.findIndex(h => keys.some(k => h === k));
      if (exact >= 0) return exact;
      return header.findIndex(h => keys.some(k => h.includes(k)));
    };

    const dateIdx = findIndex(['날짜', 'date']);
    const currIdx = findIndex(['통화', 'currency', '국가', 'country']);
    const kindIdx = findIndex(['분류', 'kind', 'category']);
    const methodIdx = findIndex(['결제수단', 'method', 'payment']);
    const ownerIdx = findIndex(['소유자', 'owner', 'user']);
    const priceIdx = findIndex(['금액', 'price', 'amount']);
    const memoIdx = findIndex(['메모', 'memo', 'note', 'description']);
    const instGroupIdx = findIndex(['할부그룹', 'installment_group']);
    const instIndexIdx = findIndex(['할부회차', 'installment_index']);
    const instTotalIdx = findIndex(['할부개월', '할부총개월', 'installment_total']);
    const instTotalPriceIdx = findIndex(['할부총액', 'installment_total_price']);

    const items = [];
    for (let i = 1; i < lines.length; i++) {
      const row = parseRow(lines[i]);
      if (row.length < 2) continue;

      const rawPrice = priceIdx >= 0 ? row[priceIdx] : '0';
      const price = parsePrice(rawPrice);
      const curr = currIdx >= 0 ? row[currIdx] : '';
      const rawDate = dateIdx >= 0 ? row[dateIdx] : '';
      const instGroup = instGroupIdx >= 0 ? (row[instGroupIdx] || '').trim() : '';

      const item = {
        date: rawDate || getTodayLocalDate(),
        currency: curr,
        country: curr,
        kind: kindIdx >= 0 ? row[kindIdx] : '',
        method: methodIdx >= 0 ? row[methodIdx] : '',
        owner: ownerIdx >= 0 ? row[ownerIdx] : '',
        price,
        memo: memoIdx >= 0 ? row[memoIdx] : ''
      };

      if (instGroup) {
        item.installment_group = instGroup;
        item.installment_index = instIndexIdx >= 0 ? (Number(row[instIndexIdx]) || 0) : 0;
        item.installment_total = instTotalIdx >= 0 ? (Number(row[instTotalIdx]) || 0) : 0;
        item.installment_total_price = instTotalPriceIdx >= 0 ? parsePrice(row[instTotalPriceIdx]) : 0;
      }

      items.push(item);
    }

    return items;
  }

  setOptions(optionsList) {
    this.options = optionsList;
    this.renderOptionsList();
  }

  renderOptionsList() {
    const container = this.querySelector('#options-container');
    if (!container) return;

    const categories = [
      { key: 'Currency', icon: '💱', label: 'Currency (통화)', match: (c) => c === 'currency' || c === 'country' },
      { key: 'Kind', icon: '🏷️', label: 'Kind (분류)', match: (c) => c === 'kind' },
      { key: 'Method', icon: '💳', label: 'Method (결제수단)', match: (c) => c === 'method' },
      { key: 'Owner', icon: '👤', label: 'Owner (소유자)', match: (c) => c === 'owner' }
    ];

    container.innerHTML = categories.map(cat => {
      const itemsInCat = this.options.filter(o => o.category && cat.match(o.category.toLowerCase()));
      return `
        <div class="option-category-block ai-section-card">
          <div class="ai-section-header">
            <h4 class="category-title ai-section-title">${cat.icon} ${cat.label}</h4>
            <span class="ai-section-badge">${itemsInCat.length}개</span>
          </div>
          <div class="option-chips">
            ${itemsInCat.map(o => `
              <span class="option-chip">
                <span class="chip-label">${this.escape(o.option)}</span>
                <button type="button" class="chip-delete" data-delete-option-id="${o.id}" data-option-name="${this.escape(o.option)}" aria-label="${this.escape(o.option)} 삭제" title="삭제">&times;</button>
              </span>
            `).join('')}
            ${itemsInCat.length === 0 ? '<span class="empty-note">항목 없음</span>' : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  async handleClearExpenses() {
    const statusEl = this.querySelector('#reset-status-feedback');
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
      if (statusEl) {
        statusEl.className = 'migration-status info';
        statusEl.textContent = '지출 내역 삭제 중...';
      }

      const res = await api.resetData('clear_items');

      if (statusEl) {
        statusEl.className = 'migration-status success';
        statusEl.textContent = `✓ ${res.message || '모든 지출 내역이 삭제되었습니다.'}`;
      }

      this.dispatchEvent(new CustomEvent('data-reset', {
        bubbles: true,
        composed: true,
        detail: { mode: 'clear_items', deletedCount: res.deletedCount }
      }));
    } catch (err) {
      if (statusEl) {
        statusEl.className = 'migration-status error';
        statusEl.textContent = `삭제 실패: ${err.message}`;
      }
    }
  }

  async handleResetAllData() {
    const statusEl = this.querySelector('#reset-status-feedback');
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
      if (statusEl) {
        statusEl.className = 'migration-status info';
        statusEl.textContent = '전체 데이터 초기화 실행 중...';
      }

      const res = await api.resetData('reset_all');

      if (statusEl) {
        statusEl.className = 'migration-status success';
        statusEl.textContent = `✓ ${res.message || '전체 데이터가 초기화되었습니다.'}`;
      }

      // Reload options from backend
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
      if (statusEl) {
        statusEl.className = 'migration-status error';
        statusEl.textContent = `초기화 실패: ${err.message}`;
      }
    }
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
