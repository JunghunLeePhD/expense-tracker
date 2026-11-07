import { api, parsePrice, exportToCsv, exportDb } from '../api.js';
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
    this.activeTab = 'categories'; // 'categories' | 'migration'
    this.selectedFile = null;
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="modal-backdrop" data-action="close"></div>
      <div class="modal-dialog modal-options" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div class="modal-tabs">
            <button type="button" class="btn-modal-tab active" data-tab="categories">⚙️ 카테고리 관리</button>
            <button type="button" class="btn-modal-tab" data-tab="migration">📦 마이그레이션 & 백업</button>
            <button type="button" class="btn-modal-tab" data-tab="appearance">🎨 테마 & 화면</button>
          </div>
          <button type="button" class="btn-close" data-action="close" aria-label="Close">&times;</button>
        </div>

        <div class="modal-body">
          <!-- Tab 1: Category Options -->
          <div class="tab-pane active" id="pane-categories">
            <form id="add-option-form" class="add-option-form">
              <select id="new-opt-category" required>
                <option value="currency">Currency (통화)</option>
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

          <!-- Tab 2: Legacy Migration -->
          <div class="tab-pane" id="pane-migration" style="display: none;">
            <div class="migration-container">
              <p class="migration-desc">
                이전 버전의 SQLite 데이터베이스(<code>db.sqlite</code>)를 마우스로 끌어다 놓아 새로운 PocketBase로 지출 내역 및 카테고리를 한 번에 마이그레이션합니다.
              </p>

              <!-- Drag & Drop SQLite DB Migration Card -->
              <div class="migration-card migration-dropzone-card">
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
                <div id="dropzone-migration-status" class="migration-status"></div>
              </div>

              <!-- Secondary Option: Server-Path Migration (collapsible) -->
              <details class="migration-advanced-details">
                <summary class="migration-advanced-summary">⚙️ 서버 로컬 파일 경로로 직접 가져오기 (NAS 관리자용)</summary>
                <div class="migration-card migration-card-secondary">
                  <p class="migration-card-subtitle">
                    NAS 또는 서버 디스크의 <code>./data/db.sqlite</code> 경로에서 직접 지출 내역을 가져옵니다.
                  </p>
                  <div class="migration-input-row">
                    <input type="text" id="legacy-db-path" value="./data/db.sqlite" placeholder="서버 SQLite 파일 경로" />
                    <button type="button" class="btn btn-secondary" id="btn-run-sqlite-migration">가져오기 실행</button>
                  </div>
                  <div id="sqlite-migration-status" class="migration-status"></div>
                </div>
              </details>

              <!-- Data Export & Backup Section -->
              <div class="migration-card export-card" style="margin-top: 1.25rem;">
                <h4 style="margin: 0 0 0.5rem 0; font-size: 0.95rem; font-weight: 600; display: flex; align-items: center; gap: 0.5rem;">
                  <span>💾</span> 데이터 내보내기 & 백업 (Export & Backup)
                </h4>
                <p class="migration-card-subtitle" style="margin-bottom: 0.85rem; font-size: 0.85rem; color: var(--color-text-secondary, #666);">
                  현재 등록된 모든 지출 내역과 카테고리를 단일 SQLite 데이터베이스(<code>.db</code>) 또는 Excel 호환 CSV 파일로 내보냅니다.
                </p>
                <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
                  <button type="button" class="btn btn-secondary" id="btn-export-db-modal" style="display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.5rem 1rem; cursor: pointer;">
                    <span>🗄️</span> <strong>SQLite DB 다운로드 (.db)</strong>
                  </button>
                  <button type="button" class="btn btn-secondary" id="btn-export-csv-modal" style="display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.5rem 1rem; cursor: pointer;">
                    <span>📥</span> <strong>CSV 내보내기 (.csv)</strong>
                  </button>
                </div>
              </div>

              <!-- Danger Zone: Clear / Initialize Data -->
              <div class="migration-card migration-card-danger" style="margin-top: 1.25rem;">
                <h4 class="migration-card-title danger-title" style="margin: 0 0 0.5rem 0; font-size: 0.95rem; font-weight: 700; display: flex; align-items: center; gap: 0.5rem;">
                  <span>⚠️</span> 데이터 초기화 및 전체 삭제 (Danger Zone)
                </h4>
                <p class="migration-card-subtitle danger-subtitle" style="margin-bottom: 0.85rem; font-size: 0.85rem;">
                  등록된 모든 지출 내역을 삭제하거나, 기본 카테고리 옵션으로 공장 초기화합니다. 이 작업은 되돌릴 수 없으므로 미리 백업하는 것을 권장합니다.
                </p>
                <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
                  <button type="button" class="btn btn-danger" id="btn-clear-expenses" style="display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.5rem 1rem; cursor: pointer;">
                    <span>🗑️</span> <strong>지출 내역 전체 삭제 (Clear Expenses)</strong>
                  </button>
                  <button type="button" class="btn btn-danger-dark" id="btn-reset-all-data" style="display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.5rem 1rem; cursor: pointer;">
                    <span>🔄</span> <strong>전체 데이터 초기화 (Factory Reset)</strong>
                  </button>
                </div>
                <div id="reset-status-feedback" class="migration-status" style="margin-top: 0.6rem;"></div>
              </div>

            </div>
          </div>

          <!-- Tab 3: Appearance & Theme Settings -->
          <div class="tab-pane" id="pane-appearance" style="display: none;">
            <div class="theme-settings-container">
              <div class="theme-card">
                <h4 class="theme-card-title">🎨 테마 모드 선택 (Theme Mode)</h4>
                <p class="theme-card-subtitle">화면의 밝기와 색상 테마를 선택하세요. 기기 환경 또는 개인 선호도에 맞춰 언제든지 변경할 수 있습니다.</p>

                <div class="theme-options-grid" id="theme-options-grid">
                  <label class="theme-choice-card" data-preference="light">
                    <input type="radio" name="theme-pref" value="light" class="theme-radio" />
                    <div class="theme-choice-content">
                      <span class="theme-choice-icon">☀️</span>
                      <div class="theme-choice-info">
                        <strong class="theme-choice-name">라이트 모드 (Light)</strong>
                        <span class="theme-choice-desc">깨끗하고 밝은 기본 인터페이스</span>
                      </div>
                    </div>
                  </label>

                  <label class="theme-choice-card" data-preference="dark">
                    <input type="radio" name="theme-pref" value="dark" class="theme-radio" />
                    <div class="theme-choice-content">
                      <span class="theme-choice-icon">🌙</span>
                      <div class="theme-choice-info">
                        <strong class="theme-choice-name">다크 모드 (Dark)</strong>
                        <span class="theme-choice-desc">눈이 편안한 어두운 슬레이트 인터페이스</span>
                      </div>
                    </div>
                  </label>

                  <label class="theme-choice-card" data-preference="system">
                    <input type="radio" name="theme-pref" value="system" class="theme-radio" />
                    <div class="theme-choice-content">
                      <span class="theme-choice-icon">💻</span>
                      <div class="theme-choice-info">
                        <strong class="theme-choice-name">시스템 설정 동기화 (Auto)</strong>
                        <span class="theme-choice-desc">기기 OS 다크/라이트 설정에 자동 연동</span>
                      </div>
                    </div>
                  </label>
                </div>

                <div class="theme-status-box" id="theme-status-box"></div>

                <div class="theme-tip-box">
                  💡 <strong>단축키 안내:</strong> 키보드 <code>Alt + L</code> (또는 좌측 사이드바 / 모바일 헤더의 테마 버튼)을 눌러 언제든지 즉시 다크/라이트 모드를 전환할 수 있습니다.
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close">닫기</button>
        </div>
      </div>
    `;

    this.bindEvents();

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

    this._unsubs.push(
      store.subscribe('themePreference', (pref) => {
        this.updateThemeUI(pref, store.getState().activeTheme);
      })
    );

    this._unsubs.push(
      store.subscribe('activeTheme', (active) => {
        this.updateThemeUI(store.getState().themePreference, active);
      })
    );

    this.updateThemeUI();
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

    // Add option form
    const form = this.querySelector('#add-option-form');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const catSelect = this.querySelector('#new-opt-category');
      const valInput = this.querySelector('#new-opt-value');
      let category = catSelect.value;
      if (category.toLowerCase() === 'country') category = 'Currency';
      const option = valInput.value.trim();

      if (!option) return;

      this.dispatchEvent(new CustomEvent('add-option', {
        bubbles: true,
        composed: true,
        detail: { category, option }
      }));

      valInput.value = '';
    });

    // Setup Drag & Drop Zone for SQLite DB
    this.setupDropzone();

    // Run Server SQLite Migration
    this.querySelector('#btn-run-sqlite-migration')?.addEventListener('click', () => this.handleSqliteMigration());

    // Export DB and CSV from modal
    this.querySelector('#btn-export-db-modal')?.addEventListener('click', () => {
      exportDb();
    });
    this.querySelector('#btn-export-csv-modal')?.addEventListener('click', () => {
      const nowStr = new Date().toISOString().split('T')[0];
      exportToCsv(store.getState().items, `expenses_${nowStr}.csv`);
    });

    // Clear Expenses and Reset Data triggers
    this.querySelector('#btn-clear-expenses')?.addEventListener('click', () => this.handleClearExpenses());
    this.querySelector('#btn-reset-all-data')?.addEventListener('click', () => this.handleResetAllData());

    // Theme Option Selection
    const themeGrid = this.querySelector('#theme-options-grid');
    if (themeGrid) {
      themeGrid.addEventListener('click', (e) => {
        const card = e.target.closest('.theme-choice-card');
        if (!card) return;
        const pref = card.dataset.preference;
        if (pref) {
          store.setTheme(pref);
        }
      });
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
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    const paneCats = this.querySelector('#pane-categories');
    const paneMig = this.querySelector('#pane-migration');
    const paneApp = this.querySelector('#pane-appearance');
    if (paneCats) paneCats.style.display = tabName === 'categories' ? 'block' : 'none';
    if (paneMig) paneMig.style.display = tabName === 'migration' ? 'block' : 'none';
    if (paneApp) paneApp.style.display = tabName === 'appearance' ? 'block' : 'none';

    if (tabName === 'appearance') {
      this.updateThemeUI();
    }
  }

  updateThemeUI(preference, activeTheme) {
    const pref = preference || store.getState().themePreference || 'system';
    const active = activeTheme || store.getState().activeTheme || 'light';

    const cards = this.querySelectorAll('.theme-choice-card');
    cards.forEach(card => {
      const p = card.dataset.preference;
      const isSelected = p === pref;
      card.classList.toggle('selected', isSelected);
      const radio = card.querySelector('input[type="radio"]');
      if (radio) radio.checked = isSelected;
    });

    const statusBox = this.querySelector('#theme-status-box');
    if (statusBox) {
      const prefNames = {
        light: '☀️ 라이트 모드 (항상 밝게)',
        dark: '🌙 다크 모드 (항상 어둡게)',
        system: `💻 시스템 설정 동기화 (${active === 'dark' ? '현재 다크 모드 감지됨' : '현재 라이트 모드 감지됨'})`
      };
      statusBox.innerHTML = `<strong>현재 설정:</strong> ${prefNames[pref] || prefNames.system} &nbsp;|&nbsp; <strong>적용 상태:</strong> ${active === 'dark' ? '🌙 다크 테마 적용 중' : '☀️ 라이트 테마 적용 중'}`;
    }
  }

  async handleSqliteMigration() {
    const pathInput = this.querySelector('#legacy-db-path');
    const statusDiv = this.querySelector('#sqlite-migration-status');
    const btn = this.querySelector('#btn-run-sqlite-migration');
    const dbPath = pathInput ? pathInput.value.trim() : './data/db.sqlite';

    if (!dbPath) {
      alert('SQLite 파일 경로를 입력해 주세요.');
      return;
    }

    btn.disabled = true;
    statusDiv.className = 'migration-status info';
    statusDiv.textContent = '마이그레이션 실행 중... 잠시만 기다려 주세요.';

    try {
      const result = await api.migrateFromLegacyDb(dbPath);
      statusDiv.className = 'migration-status success';
      statusDiv.innerHTML = `
        <div style="margin-top: 0.25rem;">
          <div>✓ 마이그레이션 성공! 지출 내역 ${result.itemsMigrated || 0}건, 옵션 ${result.optionsMigrated || 0}건을 성공적으로 가져왔습니다.</div>
          <button type="button" class="btn btn-secondary btn-sm" data-action="close" style="margin-top: 0.5rem; width: 100%;">
            👉 마이그레이션된 전체 내역 확인하기 (창 닫기)
          </button>
        </div>
      `;
      // Dispatch event to refresh app data
      this.dispatchEvent(new CustomEvent('migration-completed', { bubbles: true, composed: true }));
    } catch (err) {
      statusDiv.className = 'migration-status error';
      statusDiv.textContent = `❌ 오류: ${err.message}`;
    } finally {
      btn.disabled = false;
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
    const findIndex = (keys) => header.findIndex(h => keys.some(k => h.includes(k)));

    const dateIdx = findIndex(['날짜', 'date']);
    const currIdx = findIndex(['통화', 'currency', '국가', 'country']);
    const kindIdx = findIndex(['분류', 'kind', 'category']);
    const methodIdx = findIndex(['결제수단', 'method', 'payment']);
    const ownerIdx = findIndex(['소유자', 'owner', 'user']);
    const priceIdx = findIndex(['금액', 'price', 'amount']);
    const memoIdx = findIndex(['메모', 'memo', 'note', 'description']);

    const items = [];
    for (let i = 1; i < lines.length; i++) {
      const row = parseRow(lines[i]);
      if (row.length < 2) continue;

      const rawPrice = priceIdx >= 0 ? row[priceIdx] : '0';
      const price = parsePrice(rawPrice);
      const curr = currIdx >= 0 ? row[currIdx] : '';

      items.push({
        date: dateIdx >= 0 ? row[dateIdx] : new Date().toISOString().split('T')[0],
        currency: curr,
        country: curr,
        kind: kindIdx >= 0 ? row[kindIdx] : '',
        method: methodIdx >= 0 ? row[methodIdx] : '',
        owner: ownerIdx >= 0 ? row[ownerIdx] : '',
        price,
        memo: memoIdx >= 0 ? row[memoIdx] : ''
      });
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
      { key: 'Currency', label: 'Currency (통화)', match: (c) => c === 'currency' || c === 'country' },
      { key: 'Kind', label: 'Kind (분류)', match: (c) => c === 'kind' },
      { key: 'Method', label: 'Method (결제수단)', match: (c) => c === 'method' },
      { key: 'Owner', label: 'Owner (소유자)', match: (c) => c === 'owner' }
    ];

    container.innerHTML = categories.map(cat => {
      const itemsInCat = this.options.filter(o => o.category && cat.match(o.category.toLowerCase()));
      return `
        <div class="option-category-block">
          <h4 class="category-title">${cat.label} (${itemsInCat.length})</h4>
          <div class="option-chips">
            ${itemsInCat.map(o => `
              <span class="option-chip">
                <span class="chip-label">${this.escape(o.option)}</span>
                <button type="button" class="chip-delete" data-delete-option-id="${o.id}" data-option-name="${this.escape(o.option)}" title="삭제">&times;</button>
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
      `🚨 [위험: 전체 데이터 공장 초기화]\n\n1. 모든 지출 내역(총 ${total.toLocaleString()}건)이 영구 삭제됩니다.\n2. 추가한 모든 카테고리 옵션이 삭제되고 기본값으로 복원됩니다.\n3. 월간 목표 예산 설정이 초기화됩니다.\n\n정말 초기화하시려면 아래에 "초기화"를 정확히 입력하세요:`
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

      // Reset monthly budget in store
      store.setBudget(0);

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

  open(syncStore = true) {
    this.renderOptionsList();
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
