/**
 * <mode-toast>
 * Centered animated flash overlay indicating mode change ("검색" or "추가")
 */
export class ModeToast extends HTMLElement {
  constructor() {
    super();
    this.timer = null;
  }

  connectedCallback() {
    this.className = 'mode-toast';
    this.innerHTML = `<span class="mode-toast-text"></span>`;
  }

  show(mode) {
    if (this.timer) {
      clearTimeout(this.timer);
    }

    const textEl = this.querySelector('.mode-toast-text');
    if (!textEl) return;

    const isAdd = mode === 'add';
    textEl.textContent = isAdd ? '추가' : '검색';

    this.classList.remove('mode-add', 'mode-search', 'active');
    this.classList.add(isAdd ? 'mode-add' : 'mode-search');

    // Force reflow for CSS transition
    void this.offsetWidth;
    this.classList.add('active');

    this.timer = setTimeout(() => {
      this.classList.remove('active');
    }, 550);
  }

  showMessage(msg) {
    if (this.timer) {
      clearTimeout(this.timer);
    }

    const textEl = this.querySelector('.mode-toast-text');
    if (!textEl) return;

    textEl.textContent = msg;
    this.classList.remove('mode-add', 'mode-search', 'active');
    this.classList.add('mode-search');

    void this.offsetWidth;
    this.classList.add('active');

    this.timer = setTimeout(() => {
      this.classList.remove('active');
    }, 850);
  }
}

customElements.define('mode-toast', ModeToast);
