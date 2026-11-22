import { store } from '../store.js';
import {
  formatCurrency,
  formatCurrencyTotals,
  groupItemsByCurrency,
  computeStatsBreakdown,
  computeDailyCategorySeries,
  formatChartAxisTick
} from '../api.js';

/**
 * <expense-stats>
 * Visual spending analytics component displaying daily category charts & category/member breakdown.
 * Subscribes autonomously to the reactive store.
 */
export class ExpenseStats extends HTMLElement {
  constructor() {
    super();
    this.items = [];
    this.filters = store.getState().filters || {};
    this.isOpen = false;
    this.selectedCurrencyKey = null;
    this.excludedChartKinds = new Set();
    this.selectedChartDate = null;
    this._soloRestoreExcluded = null;
    this._holdTimer = null;
    this._pendingLongPressRelease = false;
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
      store.subscribe('filters', (filters) => {
        this.filters = filters || {};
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
    this.clearHoldTimer();
    this._unsubs.forEach(unsub => unsub());
    this._unsubs = [];
  }

  clearHoldTimer() {
    if (this._holdTimer) {
      clearTimeout(this._holdTimer);
      this._holdTimer = null;
    }
  }

  getActiveCurrencyKindNames() {
    const currencyGroups = groupItemsByCurrency(this.items);
    const activeGroup = currencyGroups.find((g) => g.key === this.selectedCurrencyKey) || currencyGroups[0];
    if (!activeGroup) return [];
    return computeStatsBreakdown(activeGroup.items, 'kind')
      .groups
      .sort((a, b) => (b.percentNum - a.percentNum) || (b.amount - a.amount) || a.name.localeCompare(b.name))
      .map((g) => g.name);
  }

  toggleSoloChartKind(kind, allKinds = null) {
    const target = String(kind || '').trim();
    if (!target) return false;

    const available = Array.isArray(allKinds) && allKinds.length > 0
      ? allKinds
      : this.getActiveCurrencyKindNames();

    if (available.length <= 1 || !available.includes(target)) {
      return false;
    }

    const activeKinds = available.filter((name) => !this.excludedChartKinds.has(name));
    const isCurrentlySolo = activeKinds.length === 1 && activeKinds[0] === target;

    if (isCurrentlySolo) {
      if (this._soloRestoreExcluded instanceof Set) {
        this.excludedChartKinds = new Set(this._soloRestoreExcluded);
      } else {
        this.excludedChartKinds.clear();
      }
      this._soloRestoreExcluded = null;
    } else {
      if (!(this._soloRestoreExcluded instanceof Set)) {
        this._soloRestoreExcluded = new Set(
          Array.from(this.excludedChartKinds).filter((name) => available.includes(name))
        );
      }
      this.excludedChartKinds = new Set(available.filter((name) => name !== target));
    }

    if (this.isOpen) {
      this.render();
    }
    return true;
  }

  setItems(items) {
    this.items = items || [];
    if (this.isOpen) {
      this.render();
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

  renderDailyChartSection(activeGroup, scopedItems, kindBreakdown, activeCurrency) {
    const orderedKindGroups = [...kindBreakdown.groups].sort(
      (a, b) => (b.percentNum - a.percentNum) || (b.amount - a.amount) || a.name.localeCompare(b.name)
    );
    const kindColorMap = new Map(orderedKindGroups.map((g) => [g.name, g.color]));
    for (const excludedKind of Array.from(this.excludedChartKinds)) {
      if (!kindColorMap.has(excludedKind)) {
        this.excludedChartKinds.delete(excludedKind);
      }
    }

    const allKindNames = orderedKindGroups.map((g) => g.name);
    const selectedKinds = allKindNames.filter((name) => !this.excludedChartKinds.has(name));
    const allSelected = selectedKinds.length === allKindNames.length;
    const noneSelected = selectedKinds.length === 0;

    const chartSeries = computeDailyCategorySeries(scopedItems, {
      dateFilter: this.filters?.date || '',
      kindFilters: allSelected ? null : selectedKinds,
      categoryOrder: allKindNames
    });

    if (
      this.selectedChartDate &&
      !chartSeries.days.some((d) => d.date === this.selectedChartDate && d.total > 0)
    ) {
      this.selectedChartDate = null;
    }

    const selectedDay = this.selectedChartDate
      ? chartSeries.days.find((d) => d.date === this.selectedChartDate) || null
      : null;

    let peakDay = null;
    for (const day of chartSeries.days) {
      if (day.total > 0 && (!peakDay || day.total > peakDay.total)) {
        peakDay = day;
      }
    }

    const descendingTicks = [...chartSeries.ticks].reverse();
    const minColWidth = chartSeries.singleMonthLabels ? '18px' : '32px';
    let filterTagLabel = '';
    if (noneSelected) {
      filterTagLabel = '선택 없음';
    } else if (!allSelected) {
      filterTagLabel = selectedKinds.length <= 2
        ? selectedKinds.join(', ')
        : `${selectedKinds.length}/${allKindNames.length} 분류`;
    }

    return `
      <div class="daily-chart-section" id="daily-chart-section">
        <div class="daily-chart-header">
          <div class="daily-chart-title-wrap">
            <span class="daily-chart-icon" aria-hidden="true">📈</span>
            <h4 class="daily-chart-title">일별 지출 그래프</h4>
            <span class="daily-chart-currency-badge">${this.escape(activeGroup.label)}</span>
            <span class="daily-chart-scope-note">전체 소유자 합계</span>
          </div>
          <div class="daily-chart-total">
            ${filterTagLabel ? `<span class="daily-chart-filter-tag">${this.escape(filterTagLabel)}</span>` : ''}
            <strong>${this.escape(formatCurrency(chartSeries.totalAmount, activeCurrency))}</strong>
            <span class="daily-chart-days-count">(${chartSeries.activeDaysCount}일)</span>
          </div>
        </div>

        ${orderedKindGroups.length > 0 ? `
          <div class="daily-chart-filters" role="group" aria-label="그래프 표시 분류 선택">
            ${orderedKindGroups.map((g) => {
              const isChecked = !this.excludedChartKinds.has(g.name);
              return `
                <label
                  class="daily-chart-toggle-label ${isChecked ? 'is-checked' : 'is-unchecked'}"
                  data-kind="${this.escape(g.name)}"
                  style="${isChecked ? `border-color: ${g.color}; background-color: ${g.color}1c;` : ''}"
                  title="${this.escape(`${g.name} (${g.percent}%) · 클릭: 켜기/끄기 · 길게 누르기: 단독 보기/해제`)}"
                >
                  <input
                    type="checkbox"
                    class="daily-chart-toggle-input"
                    name="daily-chart-kind"
                    value="${this.escape(g.name)}"
                    ${isChecked ? 'checked' : ''}
                    style="accent-color: ${g.color};"
                  />
                  <span class="legend-dot" style="background-color: ${g.color};"></span>
                  <span class="daily-chart-toggle-text">${this.escape(g.name)}</span>
                </label>
              `;
            }).join('')}
          </div>
        ` : ''}

        ${noneSelected ? `
          <div class="daily-chart-empty">표시할 분류를 1개 이상 선택해 주세요.</div>
        ` : (chartSeries.days.length === 0 || chartSeries.yMax <= 0 ? `
          <div class="daily-chart-empty">선택한 조건에 표시할 일별 지출 내역이 없습니다.</div>
        ` : `
          <div class="daily-chart-frame">
            <div class="daily-chart-yaxis" aria-hidden="true">
              ${descendingTicks.map((tick) => `
                <span class="daily-chart-ytick">${this.escape(formatChartAxisTick(tick, activeCurrency))}</span>
              `).join('')}
            </div>
            <div class="daily-chart-scroll" id="daily-chart-scroll">
              <div
                class="daily-chart-plot"
                style="--day-count: ${chartSeries.days.length}; --bar-min-col: ${minColWidth};"
              >
                <div class="daily-chart-grid" aria-hidden="true">
                  ${[0, 25, 50, 75, 100].map((pct) => `
                    <div class="daily-chart-gridline" style="bottom: ${pct}%;"></div>
                  `).join('')}
                </div>
                <div class="daily-chart-bars" role="list" aria-label="날짜별 지출 막대 그래프">
                  ${chartSeries.days.map((day) => {
                    const segSummary = day.segments
                      .map((seg) => `${seg.kind} ${formatCurrency(seg.amount, activeCurrency)}`)
                      .join(', ');
                    const barTitle = day.total > 0
                      ? `${day.date} · 합계 ${formatCurrency(day.total, activeCurrency)}${segSummary ? ` (${segSummary})` : ''}`
                      : `${day.date} · 지출 없음`;
                    const isSelected = selectedDay?.date === day.date;
                    return `
                      <button
                        type="button"
                        role="listitem"
                        class="daily-bar-col ${day.total > 0 ? 'has-data' : 'is-empty'} ${isSelected ? 'is-selected' : ''}"
                        data-chart-date="${this.escape(day.date)}"
                        title="${this.escape(barTitle)}"
                        aria-label="${this.escape(barTitle)}"
                        ${day.total === 0 ? 'disabled' : ''}
                      >
                        <span class="daily-bar-track">
                          ${day.total > 0 ? `
                            <span class="daily-bar-pillar" style="height: ${day.heightPercent.toFixed(3)}%;">
                              ${day.segments.map((seg) => `
                                <span
                                  class="daily-bar-segment"
                                  data-kind="${this.escape(seg.kind)}"
                                  style="height: ${seg.heightPercent.toFixed(3)}%; background-color: ${kindColorMap.get(seg.kind) || this.getColorForIndex(0)};"
                                  title="${this.escape(`${day.date} · ${seg.kind}: ${formatCurrency(seg.amount, activeCurrency)} (${seg.percentOfDay}%)`)}"
                                ></span>
                              `).join('')}
                            </span>
                          ` : ''}
                        </span>
                        <span class="daily-bar-xlabel">${this.escape(day.shortLabel)}</span>
                      </button>
                    `;
                  }).join('')}
                </div>
              </div>
            </div>
          </div>

          <div class="daily-chart-detail" id="stats-chart-detail">
            ${selectedDay ? `
              <div class="daily-chart-detail-top">
                <span class="daily-chart-detail-date">${this.escape(selectedDay.date)}</span>
                <span class="daily-chart-detail-sum">합계 <strong>${this.escape(formatCurrency(selectedDay.total, activeCurrency))}</strong></span>
              </div>
              <div class="daily-chart-detail-chips">
                ${selectedDay.segments.map((seg) => {
                  const color = kindColorMap.get(seg.kind) || this.getColorForIndex(0);
                  return `
                    <span class="daily-chart-detail-chip">
                      <span class="legend-dot" style="background-color: ${color};"></span>
                      <span>${this.escape(seg.kind)}</span>
                      <strong>${this.escape(formatCurrency(seg.amount, activeCurrency))}</strong>
                      <span class="daily-chart-detail-pct">(${seg.percentOfDay}%)</span>
                    </span>
                  `;
                }).join('')}
              </div>
            ` : `
              <span class="daily-chart-hint">
                💡 막대를 클릭하면 날짜별 분류 내역을 볼 수 있습니다${peakDay ? ` · 최고 지출일: <strong>${this.escape(peakDay.date)}</strong> (${this.escape(formatCurrency(peakDay.total, activeCurrency))})` : ''}
              </span>
            `}
          </div>
        `)}
      </div>
    `;
  }

  render() {
    this.clearHoldTimer();
    if (!this.isOpen) {
      this.innerHTML = '';
      return;
    }

    const prevScrollLeft = this.querySelector('#daily-chart-scroll')?.scrollLeft || 0;
    const prevCurrencyKey = this._renderedCurrencyKey;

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

    const scopedItems = activeGroup.items;
    const activeCurrency = activeGroup.currency;

    const kindBreakdown = this.computeBreakdown('kind', scopedItems);
    const ownerBreakdown = this.computeBreakdown('owner', scopedItems);
    const dailyChartHtml = this.renderDailyChartSection(activeGroup, scopedItems, kindBreakdown, activeCurrency);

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
          <div class="stats-title-group">
            <h3 class="stats-title">📊 지출 분석 (Spending Analytics)</h3>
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

        ${dailyChartHtml}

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

    this._renderedCurrencyKey = activeGroup.key;
    const chartScrollEl = this.querySelector('#daily-chart-scroll');
    if (chartScrollEl && prevScrollLeft > 0 && prevCurrencyKey === activeGroup.key) {
      chartScrollEl.scrollLeft = prevScrollLeft;
    }

    this.querySelector('#btn-close-stats')?.addEventListener('click', () => this.toggle());
    this.querySelector('#btn-close-stats-sheet')?.addEventListener('click', () => this.close());

    this.querySelectorAll('.stats-currency-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.currencyKey;
        if (key && key !== this.selectedCurrencyKey) {
          this.selectedCurrencyKey = key;
          this.excludedChartKinds.clear();
          this._soloRestoreExcluded = null;
          this.selectedChartDate = null;
          this.render();
        }
      });
    });

    const filtersEl = this.querySelector('.daily-chart-filters');
    filtersEl?.addEventListener('click', (e) => {
      if (this._pendingLongPressRelease) {
        this._pendingLongPressRelease = false;
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    this.querySelectorAll('.daily-chart-toggle-input').forEach(checkbox => {
      checkbox.addEventListener('change', () => {
        const kind = checkbox.value;
        if (!kind) return;
        this._soloRestoreExcluded = null;
        if (checkbox.checked) {
          this.excludedChartKinds.delete(kind);
        } else {
          this.excludedChartKinds.add(kind);
        }
        this.render();
      });
    });

    this.querySelectorAll('.daily-chart-toggle-label').forEach((label) => {
      const kind = label.dataset.kind || label.querySelector('.daily-chart-toggle-input')?.value;
      if (!kind) return;

      let startX = 0;
      let startY = 0;
      let activePointerId = null;

      const cancelHold = () => {
        this.clearHoldTimer();
        label.classList.remove('is-holding');
        activePointerId = null;
      };

      label.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        this._pendingLongPressRelease = false;
        this.clearHoldTimer();
        startX = e.clientX || 0;
        startY = e.clientY || 0;
        activePointerId = e.pointerId;
        label.classList.add('is-holding');

        this._holdTimer = setTimeout(() => {
          this._holdTimer = null;
          activePointerId = null;
          label.classList.remove('is-holding');
          this._pendingLongPressRelease = true;
          if (typeof window !== 'undefined') {
            const clearReleaseFlag = () => {
              setTimeout(() => {
                this._pendingLongPressRelease = false;
              }, 80);
            };
            window.addEventListener('pointerup', clearReleaseFlag, { once: true });
            window.addEventListener('pointercancel', clearReleaseFlag, { once: true });
            window.addEventListener('blur', clearReleaseFlag, { once: true });
          }
          this.toggleSoloChartKind(kind);
        }, 450);
      });

      label.addEventListener('pointermove', (e) => {
        if (!this._holdTimer || (activePointerId !== null && e.pointerId !== activePointerId)) return;
        if (Math.hypot((e.clientX || 0) - startX, (e.clientY || 0) - startY) > 10) {
          cancelHold();
        }
      });

      label.addEventListener('pointerup', cancelHold);
      label.addEventListener('pointercancel', cancelHold);
      label.addEventListener('pointerleave', cancelHold);
      label.addEventListener('contextmenu', (e) => {
        if (this._holdTimer || this._pendingLongPressRelease) {
          e.preventDefault();
        }
      });
    });

    this.querySelectorAll('.daily-bar-col.has-data').forEach(bar => {
      bar.addEventListener('click', () => {
        const date = bar.dataset.chartDate;
        if (date) {
          this.selectedChartDate = this.selectedChartDate === date ? null : date;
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
