import { api, parsePrice, exportBackupJson } from '../api.js';
import { store } from '../store.js';

/**
 * <expense-options>
 * Manage category options (Country, Kind, Method, Owner) & Legacy Migration & Backup/Restore.
 * Subscribes autonomously to the reactive store.
 */
export class ExpenseOptions extends HTMLElement {
  constructor() {
    super();
    this.options = [];
    this.activeTab = 'categories'; // 'categories' | 'migration' | 'backup'
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="modal-backdrop" data-action="close"></div>
      <div class="modal-dialog modal-options" role="dialog" aria-modal="true">
        <div class="modal-header">
          <div class="modal-tabs">
            <button type="button" class="btn-modal-tab active" data-tab="categories">⚙️ 카테고리 관리</button>
            <button type="button" class="btn-modal-tab" data-tab="migration">📦 마이그레이션</button>
            <button type="button" class="btn-modal-tab" data-tab="backup">💾 백업 & 복원</button>
          </div>
          <button type="button" class="btn-close" data-action="close" aria-label="Close">&times;</button>
        </div>

        <div class="modal-body">
          <!-- Tab 1: Category Options -->
          <div class="tab-pane active" id="pane-categories">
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

          <!-- Tab 2: Legacy Migration -->
          <div class="tab-pane" id="pane-migration" style="display: none;">
            <div class="migration-container">
              <p class="migration-desc">
                이전 버전(SvelteKit + SQLite)의 지출 내역 및 카테고리 데이터를 새로운 PocketBase 데이터베이스로 안전하게 가져옵니다.
              </p>

              <!-- Option 1: Server SQLite File -->
              <div class="migration-card">
                <h4 class="migration-card-title">1. 서버 SQLite 데이터베이스 가져오기</h4>
                <p class="migration-card-subtitle">
                  NAS 또는 서버의 <code>./data/db.sqlite</code> 파일에서 직접 지출 내역과 옵션을 가져옵니다.
                </p>
                <div class="migration-input-row">
                  <input type="text" id="legacy-db-path" value="./data/db.sqlite" placeholder="서버 SQLite 파일 경로" />
                  <button type="button" class="btn btn-primary" id="btn-run-sqlite-migration">가져오기 실행</button>
                </div>
                <div id="sqlite-migration-status" class="migration-status"></div>
              </div>

              <!-- Option 2: CSV File Upload -->
              <div class="migration-card">
                <h4 class="migration-card-title">2. CSV 파일 업로드하여 가져오기</h4>
                <p class="migration-card-subtitle">
                  이전 버전에서 내보낸 CSV 파일 또는 스프레드시트 파일을 업로드하여 가져옵니다.
                </p>
                <div class="migration-input-row">
                  <input type="file" id="legacy-csv-input" accept=".csv" />
                  <button type="button" class="btn btn-secondary" id="btn-run-csv-migration">CSV 가져오기</button>
                </div>
                <div id="csv-migration-status" class="migration-status"></div>
              </div>
            </div>
          </div>

          <!-- Tab 3: Backup & Restore -->
          <div class="tab-pane" id="pane-backup" style="display: none;">
            <div class="migration-container">
              <p class="migration-desc">
                현재 데이터베이스에 저장된 모든 지출 내역 및 옵션을 JSON 파일로 안전하게 백업하거나, 백업 파일에서 복원합니다.
              </p>

              <!-- Backup Card -->
              <div class="migration-card">
                <h4 class="migration-card-title">1. 전체 데이터 JSON 백업 다운로드</h4>
                <p class="migration-card-subtitle">
                  등록된 모든 지출 데이터(최대 50,000건)와 설정된 옵션을 타임스탬프 JSON 파일로 즉시 저장합니다.
                </p>
                <div class="migration-input-row">
                  <button type="button" class="btn btn-primary" id="btn-download-backup">📥 JSON 백업 파일 다운로드</button>
                </div>
                <div id="backup-download-status" class="migration-status"></div>
              </div>

              <!-- Restore Card -->
              <div class="migration-card">
                <h4 class="migration-card-title">2. JSON 백업 파일로 복원</h4>
                <p class="migration-card-subtitle">
                  이전에 다운로드한 JSON 백업 파일(<code>expenses_backup_*.json</code>)을 선택하여 데이터베이스에 복원합니다. 기존 중복 항목은 안전하게 건너뜁니다.
                </p>
                <div class="migration-input-row">
                  <input type="file" id="backup-file-input" accept=".json" />
                  <button type="button" class="btn btn-secondary" id="btn-restore-backup">📤 백업 파일 복원</button>
                </div>
                <div id="backup-restore-status" class="migration-status"></div>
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

    // Run Server SQLite Migration
    this.querySelector('#btn-run-sqlite-migration')?.addEventListener('click', () => this.handleSqliteMigration());

    // Run CSV Migration
    this.querySelector('#btn-run-csv-migration')?.addEventListener('click', () => this.handleCsvMigration());

    // Run Backup Download
    this.querySelector('#btn-download-backup')?.addEventListener('click', () => this.handleExportBackup());

    // Run Backup Restore
    this.querySelector('#btn-restore-backup')?.addEventListener('click', () => this.handleRestoreBackup());
  }

  switchTab(tabName) {
    this.activeTab = tabName;
    this.querySelectorAll('.btn-modal-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    const paneCats = this.querySelector('#pane-categories');
    const paneMig = this.querySelector('#pane-migration');
    const paneBackup = this.querySelector('#pane-backup');
    if (paneCats) paneCats.style.display = tabName === 'categories' ? 'block' : 'none';
    if (paneMig) paneMig.style.display = tabName === 'migration' ? 'block' : 'none';
    if (paneBackup) paneBackup.style.display = tabName === 'backup' ? 'block' : 'none';
  }

  async handleExportBackup() {
    const statusDiv = this.querySelector('#backup-download-status');
    const btn = this.querySelector('#btn-download-backup');
    btn.disabled = true;
    statusDiv.className = 'migration-status info';
    statusDiv.textContent = '데이터를 수집하여 백업 파일을 생성하는 중...';

    try {
      const data = await exportBackupJson();
      statusDiv.className = 'migration-status success';
      statusDiv.textContent = `✓ 백업 다운로드 완료! 총 ${data.totalItems}건의 지출 내역과 ${data.totalOptions}건의 옵션이 저장되었습니다.`;
    } catch (err) {
      statusDiv.className = 'migration-status error';
      statusDiv.textContent = `❌ 백업 다운로드 실패: ${err.message}`;
    } finally {
      btn.disabled = false;
    }
  }

  async handleRestoreBackup() {
    const fileInput = this.querySelector('#backup-file-input');
    const statusDiv = this.querySelector('#backup-restore-status');
    const btn = this.querySelector('#btn-restore-backup');

    if (!fileInput.files || fileInput.files.length === 0) {
      alert('복원할 JSON 백업 파일을 선택해 주세요.');
      return;
    }

    const file = fileInput.files[0];
    btn.disabled = true;
    statusDiv.className = 'migration-status info';
    statusDiv.textContent = '백업 파일 분석 및 복원 진행 중...';

    try {
      const text = await file.text();
      const backupData = JSON.parse(text);

      if (!backupData || (!Array.isArray(backupData.items) && !Array.isArray(backupData.options))) {
        throw new Error('유효한 ExpenseTracker 백업 JSON 파일이 아닙니다.');
      }

      const result = await api.restoreBackup(backupData);
      statusDiv.className = 'migration-status success';
      statusDiv.textContent = `✓ 복원 완료! 지출 내역 ${result.itemsMigrated || 0}건, 옵션 ${result.optionsMigrated || 0}건을 성공적으로 반영했습니다.`;

      this.dispatchEvent(new CustomEvent('migration-completed', { bubbles: true, composed: true }));
      fileInput.value = '';
    } catch (err) {
      statusDiv.className = 'migration-status error';
      statusDiv.textContent = `❌ 복원 오류: ${err.message}`;
    } finally {
      btn.disabled = false;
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
      statusDiv.textContent = `✓ 마이그레이션 성공! 지출 내역 ${result.itemsMigrated || 0}건, 옵션 ${result.optionsMigrated || 0}건을 성공적으로 가져왔습니다.`;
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
        if (it.country && it.country.trim()) optionsMap.set(`Country:${it.country.trim()}`, { category: 'Country', option: it.country.trim() });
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
    const countryIdx = findIndex(['국가', 'country']);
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

      items.push({
        date: dateIdx >= 0 ? row[dateIdx] : new Date().toISOString().split('T')[0],
        country: countryIdx >= 0 ? row[countryIdx] : '',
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

    const categories = ['Country', 'Kind', 'Method', 'Owner'];
    container.innerHTML = categories.map(cat => {
      const itemsInCat = this.options.filter(o => o.category && o.category.toLowerCase() === cat.toLowerCase());
      return `
        <div class="option-category-block">
          <h4 class="category-title">${cat} (${itemsInCat.length})</h4>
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
