/**
 * <mode-toast>
 * Centered animated flash overlay for action/theme toast notifications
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

  showMessage(msg) {
    if (this.timer) {
      clearTimeout(this.timer);
    }

    const textEl = this.querySelector('.mode-toast-text');
    if (!textEl) return;

    textEl.textContent = msg;
    this.classList.remove('active');
    this.classList.add('mode-theme');

    void this.offsetWidth;
    this.classList.add('active');

    this.timer = setTimeout(() => {
      this.classList.remove('active');
    }, 850);
  }
}

customElements.define('mode-toast', ModeToast);
