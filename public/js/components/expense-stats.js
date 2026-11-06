import { store } from '../store.js';
import { formatCurrency, formatCurrencyTotals } from '../api.js';

/**
 * <expense-stats>
 * Visual spending analytics component displaying monthly budget & category & member breakdown.
 * Subscribes autonomously to the reactive store.
 */
export class ExpenseStats extends HTMLElement {
  constructor() {
    super();
    this.items = [];
    this.isOpen = false;
    this.monthlyBudget = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('expense_monthly_budget')) || 0 : 0;
    this._unsubs = [];
  }

  connectedCallback() {
    this.className = 'expense-stats-panel';

    this._unsubs.push(
      store.subscribe('items', (items) => {
        this.items = items || [];
        if (this.isOpen) this.render();
      })
    );

    this._unsubs.push(
      store.subscribe('monthlyBudget', (b) => {
        this.monthlyBudget = Number(b) || 0;
        if (this.isOpen) this.render();
      })
    );

    this._unsubs.push(
      store.subscribe('isStatsOpen', (open) => {
        this.isOpen = Boolean(open);
        this.classList.toggle('open', this.isOpen);
        this.render();
      })
    );

    this.render();
  }

  disconnectedCallback() {
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  setItems(items) {
    this.items = items || [];
    if (this.isOpen) {
      this.render();
    }
  }

  getMonthlyBudget() {
    return this.monthlyBudget;
  }

  setMonthlyBudget(amount) {
    store.setBudget(amount);
  }

  promptSetBudget() {
    const current = this.monthlyBudget > 0 ? this.monthlyBudget : 2500000;
    const input = prompt(
      '이번 달 목표 예산 금액을 입력하세요:\n(0 또는 취소 시 예산 설정을 해제합니다)',
      String(current)
    );
    if (input === null) return;
    const num = Number(input.replace(/[^0-9]/g, '')) || 0;
    this.setMonthlyBudget(num);
  }

  toggle() {
    store.toggleStats();
    return this.isOpen;
  }

  open() {
    store.setStatsOpen(true);
  }

  close() {
    store.setStatsOpen(false);
  }

  getColorForIndex(index) {
    const palette = [
      '#3b82f6', // blue
      '#10b981', // emerald
      '#f59e0b', // amber
      '#ec4899', // pink
      '#8b5cf6', // purple
      '#06b6d4', // cyan
      '#f97316', // orange
      '#6366f1', // indigo
      '#14b8a6', // teal
      '#84cc16'  // lime
    ];
    return palette[index % palette.length];
  }

  computeBreakdown(key) {
    const total = this.items.reduce((acc, item) => acc + (Number(item.price) || 0), 0);
    if (total === 0) return { total: 0, groups: [] };

    const map = new Map();
    for (const item of this.items) {
      const name = item[key] || '미지정';
      const price = Number(item.price) || 0;
      if (!map.has(name)) {
        map.set(name, { amount: 0, items: [] });
      }
      const entry = map.get(name);
      entry.amount += price;
      entry.items.push(item);
    }

    const groups = Array.from(map.entries())
      .map(([name, data], index) => {
        const percent = ((data.amount / total) * 100);
        return {
          name,
          amount: data.amount,
          items: data.items,
          formattedAmount: formatCurrencyTotals(data.items),
          percent: percent.toFixed(1),
          percentNum: percent,
          color: this.getColorForIndex(index)
        };
      })
      .sort((a, b) => b.amount - a.amount);

    return { total, groups };
  }

  render() {
    if (!this.isOpen) {
      this.innerHTML = '';
      return;
    }

    const totalSpending = this.items.reduce((acc, item) => acc + (Number(item.price) || 0), 0);

    if (this.items.length === 0 || totalSpending === 0) {
      this.innerHTML = `
        <div class="stats-card">
          <div class="stats-header">
            <h3 class="stats-title">📊 지출 분석 (Spending Breakdown)</h3>
            <button type="button" class="btn-close-stats" id="btn-close-stats">&times;</button>
          </div>
          <p class="stats-empty">분석할 지출 데이터가 없습니다.</p>
        </div>
      `;
      this.querySelector('#btn-close-stats')?.addEventListener('click', () => this.toggle());
      return;
    }

    const kindBreakdown = this.computeBreakdown('kind');
    const ownerBreakdown = this.computeBreakdown('owner');

    // Budget Calculations
    const hasBudget = this.monthlyBudget > 0;
    const budgetPercent = hasBudget ? Math.min(100, (totalSpending / this.monthlyBudget) * 100) : 0;
    const rawBudgetPercent = hasBudget ? ((totalSpending / this.monthlyBudget) * 100).toFixed(1) : 0;
    const remainingBudget = this.monthlyBudget - totalSpending;
    const isOverBudget = remainingBudget < 0;

    const now = new Date();
    const lastDayOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysRemaining = Math.max(1, lastDayOfMonth - now.getDate() + 1);
    const dailyAllowance = remainingBudget > 0 ? Math.round(remainingBudget / daysRemaining) : 0;

    let budgetColor = '#10b981'; // green
    if (rawBudgetPercent >= 90) {
      budgetColor = '#ef4444'; // red
    } else if (rawBudgetPercent >= 75) {
      budgetColor = '#f59e0b'; // amber
    }

    const currencies = new Set(this.items.map(it => it.currency || it.country).filter(Boolean));
    const commonCurrency = currencies.size === 1 ? Array.from(currencies)[0] : '';
    const budgetCurrency = commonCurrency || (this.items[0]?.currency || this.items[0]?.country || '');

    this.innerHTML = `
      <div class="stats-card">
        <div class="stats-header">
          <div class="stats-title-group">
            <h3 class="stats-title">📊 지출 분석 & 월간 예산</h3>
            <span class="stats-total-badge">총 ${formatCurrencyTotals(this.items)} (${this.items.length}건)</span>
          </div>
          <button type="button" class="btn-close-stats" id="btn-close-stats" title="닫기">&times;</button>
        </div>

        <!-- Monthly Budget Section -->
        <div class="budget-card-section ${hasBudget ? '' : 'budget-empty'}">
          <div class="budget-card-header">
            <div class="budget-header-left">
              <span class="budget-icon">🎯</span>
              <span class="budget-title">월간 목표 예산</span>
              ${hasBudget ? `
                <span class="budget-status-pill" style="background-color: ${budgetColor}18; color: ${budgetColor}; border-color: ${budgetColor}40;">
                  ${isOverBudget ? `예산 초과 (+${formatCurrency(Math.abs(remainingBudget), budgetCurrency)})` : `잔여 ${formatCurrency(remainingBudget, budgetCurrency)}`}
                </span>
              ` : ''}
            </div>
            <button type="button" class="btn-budget-action" id="btn-edit-budget" title="예산 설정/변경">
              ${hasBudget ? '✏️ 예산 수정' : '+ 예산 설정'}
            </button>
          </div>

          ${hasBudget ? `
            <div class="budget-progress-container">
              <div class="budget-progress-track">
                <div class="budget-progress-fill" style="width: ${budgetPercent}%; background-color: ${budgetColor};"></div>
              </div>
              <div class="budget-stats-row">
                <span class="budget-stat-item">
                  <strong>${formatCurrency(totalSpending, budgetCurrency)}</strong> / ${formatCurrency(this.monthlyBudget, budgetCurrency)} (${rawBudgetPercent}%)
                </span>
                <span class="budget-stat-item budget-daily-tip">
                  남은 ${daysRemaining}일 · 하루 권장: <strong>${formatCurrency(dailyAllowance, budgetCurrency)}</strong>
                </span>
              </div>
            </div>
          ` : `
            <p class="budget-empty-desc">이번 달 목표 예산을 설정하여 지출 속도와 일일 권장 지출액을 관리해보세요.</p>
          `}
        </div>

        <div class="stats-grid">
          <!-- Category Breakdown -->
          <div class="stats-section">
            <h4 class="stats-section-title">분류별 지출 (Category)</h4>
            <!-- Stacked Proportion Bar -->
            <div class="stats-progress-bar">
              ${kindBreakdown.groups.map(g => `
                <div class="stats-bar-segment" style="width: ${g.percent}%; background-color: ${g.color};" title="${this.escape(g.name)}: ${g.percent}% (${g.formattedAmount})"></div>
              `).join('')}
            </div>
            <!-- Category Chips (Clickable) -->
            <div class="stats-legend">
              ${kindBreakdown.groups.map(g => `
                <div class="stats-legend-item clickable-filter" data-type="kind" data-value="${this.escape(g.name)}" title="'${this.escape(g.name)}' 항목 필터링">
                  <span class="legend-dot" style="background-color: ${g.color};"></span>
                  <span class="legend-label">${this.escape(g.name)}</span>
                  <span class="legend-amount">${g.formattedAmount}</span>
                  <span class="legend-percent">(${g.percent}%)</span>
                </div>
              `).join('')}
            </div>
          </div>

          <!-- Owner Breakdown -->
          <div class="stats-section">
            <h4 class="stats-section-title">소유자별 지출 (Owner)</h4>
            <!-- Stacked Proportion Bar -->
            <div class="stats-progress-bar">
              ${ownerBreakdown.groups.map(g => `
                <div class="stats-bar-segment" style="width: ${g.percent}%; background-color: ${g.color};" title="${this.escape(g.name)}: ${g.percent}% (${g.formattedAmount})"></div>
              `).join('')}
            </div>
            <!-- Owner Chips (Clickable) -->
            <div class="stats-legend">
              ${ownerBreakdown.groups.map(g => `
                <div class="stats-legend-item clickable-filter" data-type="owner" data-value="${this.escape(g.name)}" title="'${this.escape(g.name)}' 항목 필터링">
                  <span class="legend-dot" style="background-color: ${g.color};"></span>
                  <span class="legend-label">${this.escape(g.name)}</span>
                  <span class="legend-amount">${g.formattedAmount}</span>
                  <span class="legend-percent">(${g.percent}%)</span>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    this.querySelector('#btn-close-stats')?.addEventListener('click', () => this.toggle());
    this.querySelector('#btn-edit-budget')?.addEventListener('click', () => this.promptSetBudget());

    // Interactive filter clicks from stats
    this.querySelectorAll('.stats-legend-item.clickable-filter').forEach(item => {
      item.addEventListener('click', () => {
        const type = item.dataset.type;
        const value = item.dataset.value;
        if (type && value) {
          this.dispatchEvent(new CustomEvent('filter-by-badge', {
            bubbles: true,
            composed: true,
            detail: { type, value }
          }));
        }
      });
    });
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
}

customElements.define('expense-stats', ExpenseStats);
