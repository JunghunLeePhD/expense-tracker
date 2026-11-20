import { api } from '../api.js';
import { store } from '../store.js';

/**
 * <expense-ai-modal>
 * Modal dialog for extracting expense fields from receipt images or text via Gemini API.
 * Default tab: image drag & drop. Second tab: text file upload or direct text input.
 */
export class ExpenseAiModal extends HTMLElement {
  constructor() {
    super();
    this.activeTab = 'image'; // 'image' | 'text'
    this.selectedImageFile = null;
    this.selectedTextFile = null;
    this.previewObjectUrl = null;
    this.isAnalyzing = false;
    this._analyzeToken = 0;
    this._unsubs = [];
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="modal-backdrop" data-action="close"></div>
      <div class="modal-dialog modal-ai-input" role="dialog" aria-modal="true" aria-labelledby="ai-modal-tabs-label">
        <div class="modal-header">
          <div class="modal-tabs" id="ai-modal-tabs-label">
            <button type="button" class="btn-modal-tab active" data-ai-tab="image">🖼️ 이미지 분석</button>
            <button type="button" class="btn-modal-tab" data-ai-tab="text">📄 텍스트 입력</button>
          </div>
          <button type="button" class="btn-close" data-action="close" id="btn-ai-close-x" aria-label="Close">&times;</button>
        </div>

        <div class="modal-body">
          <div class="ai-key-warning" id="ai-key-warning" style="display: none;">
            <span>⚠️ Gemini API Key가 설정되지 않았습니다. 먼저 설정에서 API Key를 등록해 주세요.</span>
            <button type="button" class="btn btn-secondary btn-sm" id="btn-go-ai-settings">⚙️ AI 설정 열기</button>
          </div>

          <!-- Tab 1 (Default): Image Drag & Drop -->
          <div class="tab-pane active" id="ai-pane-image">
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
                      <span class="preview-file-type" id="ai-image-type">이미지 파일</span>
                    </div>
                  </div>
                  <button type="button" class="btn-remove-preview" id="btn-ai-remove-image" title="이미지 제거">&times;</button>
                </div>
              </div>
            </div>
          </div>

          <!-- Tab 2: Text File / Text Input -->
          <div class="tab-pane" id="ai-pane-text" style="display: none;">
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
                placeholder="텍스트 파일(.txt)을 업로드하거나 카드 결제 문자·명세서 내용을 직접 붙여넣으세요..."
              ></textarea>
            </div>
          </div>

          <div class="ai-model-hint" id="ai-active-model-hint"></div>

          <div id="ai-analyze-progress" class="migration-progress" style="display: none;">
            <div class="progress-bar-fill"></div>
          </div>
          <div id="ai-modal-status" class="migration-status"></div>
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-action="close" id="btn-ai-cancel">닫기</button>
          <button type="button" class="btn btn-primary" id="btn-ai-submit">✨ 제출</button>
        </div>
      </div>
    `;

    this.bindEvents();

    this._unsubs.push(
      store.subscribe('isAiModalOpen', (isOpen) => {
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
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  bindEvents() {
    this.addEventListener('click', (e) => {
      if (e.target.dataset.action === 'close') {
        this.close();
        return;
      }

      const tabBtn = e.target.closest('[data-ai-tab]');
      if (tabBtn && !this.isAnalyzing) {
        this.switchTab(tabBtn.dataset.aiTab);
        return;
      }
    });

    this.querySelector('#btn-go-ai-settings')?.addEventListener('click', () => {
      this.dispatchEvent(new CustomEvent('open-ai-settings', { bubbles: true, composed: true }));
    });

    this.querySelector('#btn-ai-submit')?.addEventListener('click', () => {
      this.handleSubmit();
    });

    // Image Dropzone
    const imgDropzone = this.querySelector('#ai-image-dropzone');
    const imgInput = this.querySelector('#ai-image-input');
    const removeImgBtn = this.querySelector('#btn-ai-remove-image');

    imgDropzone?.addEventListener('click', (e) => {
      if (e.target.closest('#btn-ai-remove-image') || this.isAnalyzing) return;
      imgInput?.click();
    });

    imgInput?.addEventListener('change', () => {
      if (imgInput.files && imgInput.files.length > 0) {
        this.handleImageSelected(imgInput.files[0]);
      }
    });

    ['dragenter', 'dragover'].forEach(evt => {
      imgDropzone?.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        imgDropzone.classList.add('drag-active');
      });
    });

    ['dragleave', 'dragend'].forEach(evt => {
      imgDropzone?.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        imgDropzone.classList.remove('drag-active');
      });
    });

    imgDropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      imgDropzone.classList.remove('drag-active');
      if (this.isAnalyzing) return;
      if (e.dataTransfer?.files?.length > 0) {
        this.handleImageSelected(e.dataTransfer.files[0]);
      }
    });

    removeImgBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.isAnalyzing) {
        this.clearSelectedImage();
      }
    });

    // Text File Dropzone
    const textDropzone = this.querySelector('#ai-text-dropzone');
    const textFileInput = this.querySelector('#ai-text-file-input');
    const removeTextFileBtn = this.querySelector('#btn-ai-remove-text-file');

    textDropzone?.addEventListener('click', (e) => {
      if (e.target.closest('#btn-ai-remove-text-file') || this.isAnalyzing) return;
      textFileInput?.click();
    });

    textFileInput?.addEventListener('change', () => {
      if (textFileInput.files && textFileInput.files.length > 0) {
        this.handleTextFileSelected(textFileInput.files[0]);
      }
    });

    ['dragenter', 'dragover'].forEach(evt => {
      textDropzone?.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        textDropzone.classList.add('drag-active');
      });
    });

    ['dragleave', 'dragend'].forEach(evt => {
      textDropzone?.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        textDropzone.classList.remove('drag-active');
      });
    });

    textDropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      textDropzone.classList.remove('drag-active');
      if (this.isAnalyzing) return;
      if (e.dataTransfer?.files?.length > 0) {
        this.handleTextFileSelected(e.dataTransfer.files[0]);
      }
    });

    removeTextFileBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!this.isAnalyzing) {
        this.clearSelectedTextFile();
      }
    });

    // Clipboard Paste support for receipt screenshots while open on image tab
    this._onPaste = (e) => {
      if (!this.classList.contains('open') || this.activeTab !== 'image' || this.isAnalyzing) return;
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

  switchTab(tabName) {
    this.activeTab = tabName === 'text' ? 'text' : 'image';
    this.querySelectorAll('[data-ai-tab]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.aiTab === this.activeTab);
    });

    const imgPane = this.querySelector('#ai-pane-image');
    const textPane = this.querySelector('#ai-pane-text');
    if (imgPane) imgPane.style.display = this.activeTab === 'image' ? 'block' : 'none';
    if (textPane) textPane.style.display = this.activeTab === 'text' ? 'block' : 'none';

    this.setStatus('', '');
    if (this.activeTab === 'text' && (typeof window === 'undefined' || window.innerWidth > 768)) {
      setTimeout(() => this.querySelector('#ai-text-input')?.focus?.(), 30);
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
      if (textarea) {
        textarea.value = content;
      }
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
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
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
      submitBtn.textContent = this.isAnalyzing ? '분석 중...' : '✨ 제출';
    }
    if (progressEl) {
      progressEl.style.display = this.isAnalyzing ? 'block' : 'none';
    }
  }

  async refreshSettingsStatus() {
    const warnEl = this.querySelector('#ai-key-warning');
    const hintEl = this.querySelector('#ai-active-model-hint');
    try {
      const settings = await api.getAiSettings();
      if (warnEl) {
        warnEl.style.display = settings.hasApiKey ? 'none' : 'flex';
      }
      if (hintEl) {
        hintEl.textContent = `사용 모델: ${settings.model}`;
      }
    } catch (_) {
      if (warnEl) warnEl.style.display = 'none';
      if (hintEl) hintEl.textContent = '';
    }
  }

  async handleSubmit() {
    if (this.isAnalyzing) return;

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
      if (token !== this._analyzeToken || !this.classList.contains('open')) {
        return;
      }

      this.clearSelectedImage();
      this.clearSelectedTextFile();
      const textArea = this.querySelector('#ai-text-input');
      if (textArea) textArea.value = '';
      this.setStatus('', '');

      this.dispatchEvent(new CustomEvent('ai-analysis-completed', {
        bubbles: true,
        composed: true,
        detail: result
      }));

      this.close();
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

  open(syncStore = true) {
    this._analyzeToken++;
    this.setAnalyzingState(false);
    this.setStatus('', '');
    this.switchTab('image');
    this.classList.add('open');
    this.refreshSettingsStatus();

    if (syncStore && !store.getState().isAiModalOpen) {
      store.openAiModal();
    }
  }

  close(syncStore = true) {
    this._analyzeToken++;
    this.setAnalyzingState(false);
    this.classList.remove('open');
    if (syncStore && store.getState().isAiModalOpen) {
      store.closeAiModal();
    }
  }
}

customElements.define('expense-ai-modal', ExpenseAiModal);
