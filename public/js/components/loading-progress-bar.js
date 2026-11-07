import { store } from '../store.js';

/**
 * <loading-progress-bar>
 * Autonomous Web Component providing a sleek top progress bar and
 * animated floating status pill during data loading.
 */
export class LoadingProgressBar extends HTMLElement {
  constructor() {
    super();
    this._unsubs = [];
    this._fadeTimeout = null;
    this._resetTimeout = null;
  }

  connectedCallback() {
    this.innerHTML = `
      <div class="loading-progress-container" id="progress-container" style="display: none;">
        <div class="loading-progress-track">
          <div class="loading-progress-fill" id="progress-fill" style="width: 0%;"></div>
        </div>
        <div class="loading-progress-pill" id="progress-pill">
          <span class="loading-spinner-dots"></span>
          <span class="loading-progress-text" id="progress-text">데이터 로딩 중...</span>
        </div>
      </div>
    `;

    this._container = this.querySelector('#progress-container');
    this._fill = this.querySelector('#progress-fill');
    this._pill = this.querySelector('#progress-pill');
    this._text = this.querySelector('#progress-text');

    this._unsubs.push(
      store.subscribe('loadingProgress', (progress, state) => {
        this.updateProgress(progress, state.isLoading);
      })
    );

    this._unsubs.push(
      store.subscribe('isLoading', (isLoading, state) => {
        this.updateLoadingState(isLoading, state.loadingProgress);
      })
    );
  }

  disconnectedCallback() {
    if (this._fadeTimeout) clearTimeout(this._fadeTimeout);
    if (this._resetTimeout) clearTimeout(this._resetTimeout);
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  updateLoadingState(isLoading, progress) {
    if (!this._container || !this._fill || !this._pill || !this._text) return;

    if (isLoading) {
      if (this._fadeTimeout) clearTimeout(this._fadeTimeout);
      if (this._resetTimeout) clearTimeout(this._resetTimeout);

      this._container.style.display = 'block';
      // Force reflow for CSS transition
      void this._container.offsetWidth;
      this._container.classList.add('active');
      this.updateProgress(progress, true);
    } else {
      // Completed - animate to 100%, show completion briefly, then fade out
      this._fill.style.width = '100%';
      if (progress && progress.total > 0) {
        this._text.textContent = `완료 (${progress.total.toLocaleString()}건)`;
      } else {
        this._text.textContent = '완료!';
      }
      this._pill.classList.add('completed');

      this._fadeTimeout = setTimeout(() => {
        this._container.classList.remove('active');

        this._resetTimeout = setTimeout(() => {
          this._container.style.display = 'none';
          this._fill.style.width = '0%';
          this._pill.classList.remove('completed');
        }, 300);
      }, 350);
    }
  }

  updateProgress(progress, isLoading) {
    if (!this._fill || !this._text || !isLoading) return;

    const percent = Number(progress?.percent) || 0;
    const loaded = Number(progress?.loaded) || 0;
    const total = Number(progress?.total) || 0;

    // Minimum 4% width when started so the user sees immediate action
    const displayPercent = percent > 0 ? percent : 4;
    this._fill.style.width = `${displayPercent}%`;

    if (progress?.message) {
      this._text.textContent = progress.message;
    } else if (total > 0) {
      this._text.textContent = `데이터 로딩 중... ${loaded.toLocaleString()} / ${total.toLocaleString()} (${percent}%)`;
    } else {
      this._text.textContent = '데이터를 불러오는 중입니다...';
    }
  }
}

customElements.define('loading-progress-bar', LoadingProgressBar);
