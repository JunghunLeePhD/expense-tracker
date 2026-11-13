import { store } from '../store.js';
import {
  formatCurrency,
  formatCurrencyTotals,
  groupItemsByCurrency,
  computeStatsBreakdown,
  analyzeStatsPeriod,
  formatNumberWithCommas,
  formatInputElementWithCommas
} from '../api.js';

/**
 * <expense-stats>
 * Visual spending analytics component displaying monthly budget & category & member breakdown.
 * Subscribes autonomously to the reactive store.
 */
export class ExpenseStats extends HTMLElement {
  constructor() {
    super();
    this.items = [];
    this.filters = store.getState().filters || {};
    this.isOpen = false;
    this.monthlyBudget = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('expense_monthly_budget')) || 0 : 0;
    this.currencyBudgets = this.loadCurrencyBudgets();
    this.selectedCurrencyKey = null;
    this.isEditingBudget = false;
    this._unsubs = [];
  }

  loadCurrencyBudgets() {
    if (typeof localStorage === 'undefined') return {};
    try {
      const raw = localStorage.getItem('expense_currency_budgets');
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  saveCurrencyBudgets() {
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem('expense_currency_budgets', JSON.stringify(this.currencyBudgets));
    } catch (_) {}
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
      store.subscribe('filters', (filters) => {
        this.filters = filters || {};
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
        if (!this.isOpen) {
          this.isEditingBudget = false;
        }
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

  getBudgetForGroup(group, isPrimaryGroup) {
    if (isPrimaryGroup || !group) {
      return this.monthlyBudget;
    }
    return Number(this.currencyBudgets[group.key]) || 0;
  }

  setBudgetForGroup(group, isPrimaryGroup, amount) {
    const num = Number(amount) || 0;
    if (isPrimaryGroup || !group) {
      this.setMonthlyBudget(num);
      return;
    }
    if (num > 0) {
      this.currencyBudgets[group.key] = num;
    } else {
      delete this.currencyBudgets[group.key];
    }
    this.saveCurrencyBudgets();
    if (this.isOpen) this.render();
  }

  promptSetBudget() {
    this.openBudgetEditor();
  }

  openBudgetEditor() {
    this.isEditingBudget = !this.isEditingBudget;
    this.render();
    if (this.isEditingBudget) {
      const input = this.querySelector('#budget-amount-input');
      if (input) {
        input.focus();
        input.select?.();
      }
    }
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

  computeBreakdown(key, sourceItems = this.items) {
    const res = computeStatsBreakdown(sourceItems, key);
    return {
      total: res.total,
      groups: res.groups.map((g, index) => ({
        ...g,
        color: this.getColorForIndex(index)
      }))
    };
  }

  render() {
    if (!this.isOpen) {
      this.innerHTML = '';
      return;
    }

    const allTotalSpending = this.items.reduce((acc, item) => acc + (Number(item.price) || 0), 0);

    if (this.items.length === 0 || allTotalSpending === 0) {
      this.innerHTML = `
        <div class="stats-card">
          <div class="mobile-sheet-header">
            <div class="sheet-drag-handle" aria-hidden="true"></div>
            <div class="sheet-header-row">
              <h3 class="sheet-title">📊 지출 분석</h3>
              <button type="button" class="btn-sheet-close" id="btn-close-stats-sheet" aria-label="닫기">&times;</button>
            </div>
          </div>
          <div class="stats-header">
            <h3 class="stats-title">📊 지출 분석 (Spending Breakdown)</h3>
            <button type="button" class="btn-close-stats" id="btn-close-stats">&times;</button>
          </div>
          <p class="stats-empty">분석할 지출 데이터가 없습니다.</p>
        </div>
      `;
      this.querySelector('#btn-close-stats')?.addEventListener('click', () => this.toggle());
      this.querySelector('#btn-close-stats-sheet')?.addEventListener('click', () => this.close());
      return;
    }

    const currencyGroups = groupItemsByCurrency(this.items);
    let activeGroup = currencyGroups.find(g => g.key === this.selectedCurrencyKey);
    if (!activeGroup) {
      activeGroup = currencyGroups[0];
      this.selectedCurrencyKey = activeGroup.key;
    }
    const isPrimaryGroup = currencyGroups.length <= 1 || activeGroup.key === currencyGroups[0].key;

    const scopedItems = activeGroup.items;
    const totalSpending = activeGroup.total;
    const budgetCurrency = activeGroup.currency;
    const activeBudget = this.getBudgetForGroup(activeGroup, isPrimaryGroup);

    const kindBreakdown = this.computeBreakdown('kind', scopedItems);
    const ownerBreakdown = this.computeBreakdown('owner', scopedItems);

    // Budget & Period Calculations
    const hasBudget = activeBudget > 0;
    const budgetPercent = hasBudget ? Math.min(100, (totalSpending / activeBudget) * 100) : 0;
    const rawBudgetPercentNum = hasBudget ? (totalSpending / activeBudget) * 100 : 0;
    const rawBudgetPercent = hasBudget ? rawBudgetPercentNum.toFixed(1) : '0';
    const remainingBudget = activeBudget - totalSpending;
    const isOverBudget = remainingBudget < 0;

    const periodInfo = analyzeStatsPeriod(this.filters?.date);
    let budgetTipHtml = '';
    if (periodInfo.kind === 'current-month') {
      if (remainingBudget > 0) {
        const dailyAllowance = Math.round(remainingBudget / periodInfo.daysRemaining);
        budgetTipHtml = `남은 ${periodInfo.daysRemaining}일 · 하루 권장: <strong>${formatCurrency(dailyAllowance, budgetCurrency)}</strong>`;
      } else {
        const dailyAvg = Math.round(totalSpending / periodInfo.daysElapsed);
        budgetTipHtml = `예산 소진 · 일평균: <strong>${formatCurrency(dailyAvg, budgetCurrency)}</strong>`;
      }
    } else if (periodInfo.kind === 'past-month') {
      const dailyAvg = Math.round(totalSpending / periodInfo.daysInMonth);
      budgetTipHtml = `기간 일평균: <strong>${formatCurrency(dailyAvg, budgetCurrency)}</strong> (${periodInfo.daysInMonth}일)`;
    } else if (periodInfo.kind === 'future-month') {
      const dailyBudget = Math.round(activeBudget / periodInfo.daysInMonth);
      budgetTipHtml = `예정 기간 (${periodInfo.daysInMonth}일 · 일 예산: <strong>${formatCurrency(dailyBudget, budgetCurrency)}</strong>)`;
    } else {
      const perItemAvg = Math.round(totalSpending / Math.max(1, activeGroup.count));
      budgetTipHtml = `조회 ${activeGroup.count}건 · 건당 평균: <strong>${formatCurrency(perItemAvg, budgetCurrency)}</strong>`;
    }

    const periodScopeNote = (periodInfo.kind === 'all' || periodInfo.kind === 'custom')
      ? `<span class="budget-period-note">(월간 예산 대비 조회 기간 합계)</span>`
      : '';

    let budgetColor = '#10b981'; // green
    if (rawBudgetPercentNum >= 90) {
      budgetColor = '#ef4444'; // red
    } else if (rawBudgetPercentNum >= 75) {
      budgetColor = '#f59e0b'; // amber
    }

    const fallbackDefaultBudget = (!activeGroup || activeGroup.symbol === '₩' || isPrimaryGroup) ? 2500000 : 1000;
    const editorSeedBudget = activeBudget > 0 ? activeBudget : fallbackDefaultBudget;
    const formattedEditorSeed = formatNumberWithCommas(String(editorSeedBudget));

    this.innerHTML = `
      <div class="stats-card">
        <div class="mobile-sheet-header">
          <div class="sheet-drag-handle" aria-hidden="true"></div>
          <div class="sheet-header-row">
            <h3 class="sheet-title">📊 지출 분석 & 예산</h3>
            <button type="button" class="btn-sheet-close" id="btn-close-stats-sheet" aria-label="닫기">&times;</button>
          </div>
        </div>
        <div class="stats-header">
          <div class="stats-title-group">
            <h3 class="stats-title">📊 지출 분석 & 월간 예산</h3>
            <span class="stats-total-badge">총 ${formatCurrencyTotals(this.items)} (${this.items.length}건)</span>
          </div>
          <button type="button" class="btn-close-stats" id="btn-close-stats" title="닫기">&times;</button>
        </div>

        ${currencyGroups.length > 1 ? `
          <div class="stats-currency-tabs" role="tablist" aria-label="통화별 분석 선택">
            ${currencyGroups.map(g => `
              <button type="button"
                class="stats-currency-pill ${g.key === activeGroup.key ? 'active' : ''}"
                data-currency-key="${this.escape(g.key)}"
                role="tab"
                aria-selected="${g.key === activeGroup.key ? 'true' : 'false'}">
                <span class="currency-pill-name">${this.escape(g.label)}</span>
                <span class="currency-pill-meta">${g.count}건 · ${this.escape(formatCurrency(g.total, g.currency))}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}

        <!-- Monthly Budget Section -->
        <div class="budget-card-section ${hasBudget ? '' : 'budget-empty'}">
          <div class="budget-card-header">
            <div class="budget-header-left">
              <span class="budget-icon">🎯</span>
              <span class="budget-title">월간 목표 예산${currencyGroups.length > 1 ? ` (${this.escape(activeGroup.label)})` : ''}</span>
              ${periodScopeNote}
              ${hasBudget ? `
                <span class="budget-status-pill" style="background-color: ${budgetColor}18; color: ${budgetColor}; border-color: ${budgetColor}40;">
                  ${isOverBudget ? `예산 초과 (+${formatCurrency(Math.abs(remainingBudget), budgetCurrency)})` : `잔여 ${formatCurrency(remainingBudget, budgetCurrency)}`}
                </span>
              ` : ''}
            </div>
            <button type="button" class="btn-budget-action" id="btn-edit-budget" title="예산 설정/변경">
              ${this.isEditingBudget ? '닫기' : (hasBudget ? '✏️ 예산 수정' : '+ 예산 설정')}
            </button>
          </div>

          ${this.isEditingBudget ? `
            <div class="budget-inline-editor" id="budget-inline-editor">
              <div class="budget-input-wrap">
                <input
                  type="text"
                  id="budget-amount-input"
                  inputmode="decimal"
                  value="${this.escape(formattedEditorSeed)}"
                  placeholder="목표 예산 금액 (0 입력 시 해제)"
                  aria-label="월간 목표 예산 금액"
                />
              </div>
              <div class="budget-editor-actions">
                <button type="button" class="btn btn-primary btn-sm" id="btn-save-budget">저장</button>
                ${hasBudget ? '<button type="button" class="btn btn-danger-outline btn-sm" id="btn-clear-budget">예산 해제</button>' : ''}
                <button type="button" class="btn btn-secondary btn-sm" id="btn-cancel-budget">취소</button>
              </div>
            </div>
          ` : ''}

          ${hasBudget ? `
            <div class="budget-progress-container">
              <div class="budget-progress-track">
                <div class="budget-progress-fill" style="width: ${budgetPercent}%; background-color: ${budgetColor};"></div>
              </div>
              <div class="budget-stats-row">
                <span class="budget-stat-item">
                  <strong>${formatCurrency(totalSpending, budgetCurrency)}</strong> / ${formatCurrency(activeBudget, budgetCurrency)} (${rawBudgetPercent}%)
                </span>
                <span class="budget-stat-item budget-daily-tip">
                  ${budgetTipHtml}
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
    this.querySelector('#btn-close-stats-sheet')?.addEventListener('click', () => this.close());
    this.querySelector('#btn-edit-budget')?.addEventListener('click', () => this.openBudgetEditor());

    const budgetInput = this.querySelector('#budget-amount-input');
    const saveInlineBudget = () => {
      if (!budgetInput) return;
      const num = Number(String(budgetInput.value || '').replace(/[^0-9.]/g, '')) || 0;
      this.isEditingBudget = false;
      this.setBudgetForGroup(activeGroup, isPrimaryGroup, num);
    };
    if (budgetInput) {
      budgetInput.addEventListener('input', () => formatInputElementWithCommas(budgetInput));
      budgetInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveInlineBudget();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.isEditingBudget = false;
          this.render();
        }
      });
    }
    this.querySelector('#btn-save-budget')?.addEventListener('click', saveInlineBudget);
    this.querySelector('#btn-clear-budget')?.addEventListener('click', () => {
      this.isEditingBudget = false;
      this.setBudgetForGroup(activeGroup, isPrimaryGroup, 0);
    });
    this.querySelector('#btn-cancel-budget')?.addEventListener('click', () => {
      this.isEditingBudget = false;
      this.render();
    });

    this.querySelectorAll('.stats-currency-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.currencyKey;
        if (key && key !== this.selectedCurrencyKey) {
          this.selectedCurrencyKey = key;
          this.render();
        }
      });
    });

    // Interactive filter clicks from stats
    this.querySelectorAll('.stats-legend-item.clickable-filter').forEach(item => {
      item.addEventListener('click', () => {
        const type = item.dataset.type;
        const value = item.dataset.value;
        if (type && value) {
          if (typeof window !== 'undefined' && window.innerWidth <= 768) {
            this.close();
          }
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
