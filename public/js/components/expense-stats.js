import { store } from '../store.js';
import { escapeHtml, formatCurrency, formatCurrencyTotals } from '../utils/format.js';
import { formatDateWithWeekday } from '../utils/date.js';
import {
  computeDailyCategorySeries,
  computeStatsBreakdown,
  formatChartAxisTick,
  getStatsColorForIndex,
  groupItemsByCurrency,
  resolveChartFilterDates
} from '../utils/stats.js';

/**
 * <expense-stats>
 * Visual spending analytics component displaying daily stacked category charts.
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
    this._holdTimer = null;
    this._pendingLongPressRelease = false;
    this._unsubs = [];
  }

  connectedCallback() {
    this.className = 'expense-stats-panel';

    this._unsubs.push(
      store.subscribe('items', (items) => {
        this.items = items || [];
        this.syncChartSelection();
        if (this.isOpen) this.render();
      }),
      store.subscribe('chartSelectedKinds', (kinds) => {
        if (kinds === null && this.excludedChartKinds.size > 0) {
          this.excludedChartKinds.clear();
          if (this.isOpen) this.render();
        }
      }),
      store.subscribe('chartSelectedDate', (date) => {
        const normalized = date ? String(date).trim() : null;
        if (this.selectedChartDate !== normalized) {
          this.selectedChartDate = normalized;
          if (this.isOpen) this.render();
        }
      }),
      store.subscribe('filters', (filters) => {
        this.filters = filters || {};
        if (this.isOpen) this.render();
      }),
      store.subscribe('isStatsOpen', (open) => {
        this.isOpen = Boolean(open);
        this.classList.toggle('open', this.isOpen);
        if (!this.isOpen) {
          this.excludedChartKinds.clear();
          this.selectedChartDate = null;
          store.setChartSelectedKinds(null);
          store.setChartSelectedDate(null);
        }
        this.render();
      })
    );

    this.render();
  }

  disconnectedCallback() {
    this.clearHoldTimer();
    this._unsubs.forEach((unsub) => unsub());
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

  /**
   * Prunes stale exclusions and syncs the chart's selected category filter
   * to the shared store so the data table stays filtered in lockstep.
   */
  syncChartSelection(kindNames = null) {
    const available = Array.isArray(kindNames)
      ? kindNames
      : this.getActiveCurrencyKindNames();

    if (available.length === 0) {
      this.excludedChartKinds.clear();
      store.setChartSelectedKinds(null);
      return [];
    }

    const availableSet = new Set(available);
    for (const excludedKind of Array.from(this.excludedChartKinds)) {
      if (!availableSet.has(excludedKind)) {
        this.excludedChartKinds.delete(excludedKind);
      }
    }

    const selectedKinds = available.filter((name) => !this.excludedChartKinds.has(name));
    const showAllKinds = selectedKinds.length === 0 || selectedKinds.length === available.length;
    store.setChartSelectedKinds(showAllKinds ? null : selectedKinds);
    return selectedKinds;
  }

  /**
   * Validates and syncs the chart's selected date bar filter to the shared store
   * so the item list and summary bar filter to that date in lockstep.
   */
  syncChartDateSelection(chartDays = null) {
    const target = String(this.selectedChartDate || '').trim();
    if (!target) {
      this.selectedChartDate = null;
      store.setChartSelectedDate(null);
      return null;
    }

    if (
      Array.isArray(chartDays) &&
      !chartDays.some((d) => d.date === target && (d.hasData || d.total > 0))
    ) {
      this.selectedChartDate = null;
      store.setChartSelectedDate(null);
      return null;
    }

    this.selectedChartDate = target;
    const filterDates = resolveChartFilterDates(this.items, target, store.getState().chartSelectedKinds);
    store.setChartSelectedDate(target, filterDates);
    return target;
  }

  /**
   * Handles long-press on a category filter toggle button:
   * - If the held option is ON, isolate the chart to only that option.
   * - If the held option is OFF, show all options in the list.
   */
  toggleSoloChartKind(kind, allKinds = null) {
    const target = String(kind || '').trim();
    if (!target) return false;

    const available = Array.isArray(allKinds) && allKinds.length > 0
      ? allKinds
      : this.getActiveCurrencyKindNames();

    if (available.length === 0 || !available.includes(target)) {
      return false;
    }

    if (this.excludedChartKinds.has(target)) {
      this.excludedChartKinds.clear();
    } else {
      this.excludedChartKinds = new Set(available.filter((name) => name !== target));
    }

    this.syncChartSelection(available);
    if (this.isOpen) {
      this.render();
    }
    return true;
  }

  setItems(items) {
    this.items = items || [];
    if (this.isOpen) this.render();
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
    return getStatsColorForIndex(index);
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

  renderChartDetailHtml(selectedDay, peakDay, kindColorMap, activeCurrency) {
    if (selectedDay) {
      const negSegments = Array.isArray(selectedDay.negativeSegments) ? selectedDay.negativeSegments : [];
      return `
        <div class="daily-chart-detail-top">
          <span class="daily-chart-detail-date">${this.escape(formatDateWithWeekday(selectedDay.date))}</span>
          <div class="daily-chart-detail-actions">
            <span class="daily-chart-detail-sum">합계 <strong>${this.escape(formatCurrency(selectedDay.total, activeCurrency))}</strong></span>
            <button type="button" class="btn-clear-chart-date" id="btn-clear-chart-date" title="날짜 필터 해제" aria-label="날짜 필터 해제">&times;</button>
          </div>
        </div>
        <div class="daily-chart-detail-chips">
          ${selectedDay.segments.map((seg) => {
            const color = kindColorMap.get(seg.kind) || this.getColorForIndex(0);
            const cancelNotes = [];
            if (seg.confirmedHatchedAmount > 0) {
              cancelNotes.push(`확인 취소 -${formatCurrency(seg.confirmedHatchedAmount, activeCurrency)}`);
            }
            if (seg.unconfirmedHatchedAmount > 0) {
              cancelNotes.push(`미확인 취소 -${formatCurrency(seg.unconfirmedHatchedAmount, activeCurrency)}`);
            }
            return `
              <span class="daily-chart-detail-chip">
                <span class="legend-dot" style="background-color: ${color};"></span>
                <span>${this.escape(seg.kind)}</span>
                <strong>${this.escape(formatCurrency(seg.amount, activeCurrency))}</strong>
                <span class="daily-chart-detail-pct">(${seg.percentOfDay}%${cancelNotes.length ? ` · ${this.escape(cancelNotes.join(', '))}` : ''})</span>
              </span>
            `;
          }).join('')}
          ${negSegments.map((seg) => {
            const color = kindColorMap.get(seg.kind) || this.getColorForIndex(0);
            const statusText = seg.isConfirmed ? '취소' : '미확인 취소';
            return `
              <span class="daily-chart-detail-chip is-negative-chip${seg.isConfirmed ? '' : ' is-unconfirmed'}">
                <span class="legend-dot" style="background-color: ${color};"></span>
                <span>${this.escape(seg.kind)}</span>
                <strong>${this.escape(formatCurrency(seg.amount, activeCurrency))}</strong>
                <span class="daily-chart-detail-pct">(${statusText})</span>
              </span>
            `;
          }).join('')}
        </div>
      `;
    }
    return `
      <span class="daily-chart-hint">
        💡 막대를 클릭하면 날짜별 분류 내역을 볼 수 있습니다${peakDay ? ` · 최고 지출일: <strong>${this.escape(formatDateWithWeekday(peakDay.date))}</strong> (${this.escape(formatCurrency(peakDay.total, activeCurrency))})` : ''}
      </span>
    `;
  }

  renderDailyChartSection(activeGroup, scopedItems, kindBreakdown, activeCurrency) {
    const orderedKindGroups = [...kindBreakdown.groups].sort(
      (a, b) => (b.percentNum - a.percentNum) || (b.amount - a.amount) || a.name.localeCompare(b.name)
    );
    const kindColorMap = new Map(orderedKindGroups.map((g) => [g.name, g.color]));
    const allKindNames = orderedKindGroups.map((g) => g.name);
    const selectedKinds = this.syncChartSelection(allKindNames);
    const showAllKinds = selectedKinds.length === allKindNames.length || selectedKinds.length === 0;

    const chartSeries = computeDailyCategorySeries(scopedItems, {
      dateFilter: this.filters?.date || '',
      kindFilters: showAllKinds ? null : selectedKinds,
      categoryOrder: allKindNames
    });

    const validSelectedDate = this.syncChartDateSelection(chartSeries.days);
    const selectedDay = validSelectedDate
      ? chartSeries.days.find((d) => d.date === validSelectedDate) || null
      : null;

    let peakDay = null;
    for (const day of chartSeries.days) {
      if (day.total > 0 && (!peakDay || day.total > peakDay.total)) {
        peakDay = day;
      }
    }

    const tickEntries = Array.isArray(chartSeries.tickEntries) && chartSeries.tickEntries.length > 0
      ? chartSeries.tickEntries
      : [...chartSeries.ticks].map((value, i, arr) => ({
        value,
        bottomPercent: arr.length > 1 ? (i / (arr.length - 1)) * 100 : 0
      }));
    const hasChartData = chartSeries.days.length > 0 && (chartSeries.yMax > 0 || chartSeries.hasNegativeBars);
    const minColWidth = chartSeries.singleMonthLabels ? '18px' : '32px';
    const dayCount = chartSeries.days.length;
    const lastDayIdx = dayCount - 1;
    const mobileMultiMonthStep = dayCount > 15 ? Math.max(1, Math.ceil(dayCount / 5)) : 2;
    const isMobileTickIndex = (day, idx) => {
      if (dayCount <= 8) return true;
      if (chartSeries.singleMonthLabels && dayCount <= 35) {
        const dayNum = Number(day.shortLabel);
        if (Number.isInteger(dayNum)) {
          return dayNum === 1 || dayNum % 5 === 0 || (idx === lastDayIdx && dayNum % 5 >= 2);
        }
      }
      if (idx === 0 || idx === lastDayIdx) return true;
      return idx % mobileMultiMonthStep === 0 && (lastDayIdx - idx) >= Math.ceil(mobileMultiMonthStep * 0.55);
    };

    const filterTagLabel = !showAllKinds
      ? (selectedKinds.length <= 2 ? selectedKinds.join(', ') : `${selectedKinds.length}/${allKindNames.length} 분류`)
      : '';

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
              const holdHint = isChecked ? '길게 누르기: 이 분류만 보기' : '길게 누르기: 전체 분류 보기';
              return `
                <button
                  type="button"
                  class="daily-chart-toggle-btn ${isChecked ? 'is-checked' : 'is-unchecked'}"
                  data-kind="${this.escape(g.name)}"
                  aria-pressed="${isChecked ? 'true' : 'false'}"
                  style="${isChecked ? `border-color: ${g.color}; background-color: ${g.color}1c;` : ''}"
                  title="${this.escape(`${g.name} (${g.percent}%) · 클릭: 켜기/끄기 · ${holdHint}`)}"
                >
                  <span class="legend-dot" style="background-color: ${g.color};"></span>
                  <span class="daily-chart-toggle-text">${this.escape(g.name)}</span>
                </button>
              `;
            }).join('')}
          </div>
        ` : ''}

        ${!hasChartData ? `
          <div class="daily-chart-empty">선택한 조건에 표시할 일별 지출 내역이 없습니다.</div>
        ` : `
          <div class="daily-chart-frame">
            <div class="daily-chart-yaxis is-positioned" aria-hidden="true">
              ${tickEntries.map((tick) => `
                <span class="daily-chart-ytick${tick.value === 0 ? ' is-zero-tick' : ''}" style="--tick-bottom: ${tick.bottomPercent.toFixed(3)}%;">${this.escape(formatChartAxisTick(tick.value, activeCurrency))}</span>
              `).join('')}
            </div>
            <div class="daily-chart-scroll" id="daily-chart-scroll">
              <div
                class="daily-chart-plot${chartSeries.hasNegativeBars ? ' has-negative-bars' : ''}"
                style="--day-count: ${chartSeries.days.length}; --bar-min-col: ${minColWidth};"
              >
                <div class="daily-chart-grid" aria-hidden="true">
                  ${tickEntries.map((tick) => `
                    <div class="daily-chart-gridline${tick.value === 0 ? ' is-zero-line' : ''}" style="bottom: ${tick.bottomPercent.toFixed(3)}%;"></div>
                  `).join('')}
                </div>
                <div class="daily-chart-bars" role="list" aria-label="날짜별 지출 막대 그래프">
                  ${chartSeries.days.map((day, idx) => {
                    const displayDate = formatDateWithWeekday(day.date);
                    const posSummary = day.segments
                      .map((seg) => `${seg.kind} ${formatCurrency(seg.amount, activeCurrency)}`)
                      .join(', ');
                    const negSummary = (day.negativeSegments || [])
                      .map((seg) => `${seg.kind} ${formatCurrency(seg.amount, activeCurrency)}${seg.isConfirmed ? '' : ' (미확인)'}`)
                      .join(', ');
                    const segSummary = [posSummary, negSummary].filter(Boolean).join(', ');
                    const barTitle = day.hasData
                      ? `${displayDate} · 합계 ${formatCurrency(day.total, activeCurrency)}${segSummary ? ` (${segSummary})` : ''}`
                      : `${displayDate} · 지출 없음`;
                    const isSelected = selectedDay?.date === day.date;
                    const isMobileTick = isMobileTickIndex(day, idx);
                    const posHeight = day.positiveHeightPercent ?? day.heightPercent ?? 0;
                    const negHeight = day.negativeHeightPercent ?? 0;
                    return `
                      <button
                        type="button"
                        role="listitem"
                        class="daily-bar-col ${day.hasData ? 'has-data' : 'is-empty'} ${isSelected ? 'is-selected' : ''} ${isMobileTick ? 'is-mobile-tick' : ''}"
                        data-chart-date="${this.escape(day.date)}"
                        title="${this.escape(barTitle)}"
                        aria-label="${this.escape(barTitle)}"
                        ${!day.hasData ? 'disabled' : ''}
                      >
                        <span class="daily-bar-track">
                          <span class="daily-bar-pos-zone" style="height: ${chartSeries.positiveAreaPercent.toFixed(3)}%;">
                            ${day.positiveTotal > 0 ? `
                              <span class="daily-bar-pillar is-positive" style="height: ${posHeight.toFixed(3)}%;">
                                ${day.segments.map((seg) => {
                                  const color = kindColorMap.get(seg.kind) || this.getColorForIndex(0);
                                  const solidPct = seg.solidPercent ?? 100;
                                  const confHatchPct = seg.confirmedHatchedPercent ?? 0;
                                  const unconfHatchPct = seg.unconfirmedHatchedPercent ?? 0;
                                  return `
                                    <span
                                      class="daily-bar-segment"
                                      data-kind="${this.escape(seg.kind)}"
                                      style="height: ${seg.heightPercent.toFixed(3)}%;"
                                      title="${this.escape(`${displayDate} · ${seg.kind}: ${formatCurrency(seg.amount, activeCurrency)} (${seg.percentOfDay}%)`)}"
                                    >
                                      ${solidPct > 0 ? `<span class="daily-bar-subseg is-solid" style="height: ${solidPct.toFixed(3)}%; background-color: ${color};"></span>` : ''}
                                      ${confHatchPct > 0 ? `<span class="daily-bar-subseg is-hatched-solid" style="height: ${confHatchPct.toFixed(3)}%; --seg-color: ${color};" title="${this.escape(`확인 취소 -${formatCurrency(seg.confirmedHatchedAmount, activeCurrency)}`)}"></span>` : ''}
                                      ${unconfHatchPct > 0 ? `<span class="daily-bar-subseg is-hatched-dashed" style="height: ${unconfHatchPct.toFixed(3)}%; --seg-color: ${color};" title="${this.escape(`미확인 취소 -${formatCurrency(seg.unconfirmedHatchedAmount, activeCurrency)}`)}"></span>` : ''}
                                    </span>
                                  `;
                                }).join('')}
                              </span>
                            ` : ''}
                          </span>
                          ${chartSeries.hasNegativeBars ? `
                            <span class="daily-bar-neg-zone" style="height: ${chartSeries.negativeAreaPercent.toFixed(3)}%;">
                              ${day.negativeTotal > 0 ? `
                                <span class="daily-bar-pillar is-negative" style="height: ${negHeight.toFixed(3)}%;">
                                  ${(day.negativeSegments || []).map((seg) => {
                                    const color = kindColorMap.get(seg.kind) || this.getColorForIndex(0);
                                    const negVariantCls = seg.variant === 'confirmed-solid'
                                      ? 'is-neg-confirmed'
                                      : (seg.variant === 'unconfirmed-hatched-dashed' ? 'is-neg-unconfirmed-hatched' : 'is-neg-unconfirmed');
                                    return `
                                      <span
                                        class="daily-bar-segment is-negative ${negVariantCls}"
                                        data-kind="${this.escape(seg.kind)}"
                                        style="height: ${seg.heightPercent.toFixed(3)}%; --seg-color: ${color}; background-color: ${color};"
                                        title="${this.escape(`${displayDate} · ${seg.kind}: ${formatCurrency(seg.amount, activeCurrency)}${seg.isConfirmed ? '' : ' (미확인)'}`)}"
                                      ></span>
                                    `;
                                  }).join('')}
                                </span>
                              ` : ''}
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

          ${chartSeries.hasCancellationVisuals ? `
            <div class="daily-chart-cancel-legend" aria-label="취소 항목 그래프 범례">
              <span class="cancel-legend-item"><span class="cancel-legend-swatch is-hatched-solid"></span>연결 취소(확인)</span>
              <span class="cancel-legend-item"><span class="cancel-legend-swatch is-hatched-dashed"></span>연결 취소(미확인)</span>
              <span class="cancel-legend-item"><span class="cancel-legend-swatch is-neg-solid"></span>하단(미연결 확인)</span>
              <span class="cancel-legend-item"><span class="cancel-legend-swatch is-neg-dashed"></span>하단 점선(미확인)</span>
            </div>
          ` : ''}

          <div class="daily-chart-detail" id="stats-chart-detail">
            ${this.renderChartDetailHtml(selectedDay, peakDay, kindColorMap, activeCurrency)}
          </div>
        `}
      </div>
    `;
  }

  bindLongPressGesture(btn, kind) {
    let startX = 0;
    let startY = 0;
    let activePointerId = null;

    const cancelHold = () => {
      this.clearHoldTimer();
      btn.classList.remove('is-holding');
      activePointerId = null;
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this._pendingLongPressRelease = false;
      this.clearHoldTimer();
      startX = e.clientX || 0;
      startY = e.clientY || 0;
      activePointerId = e.pointerId;
      btn.classList.add('is-holding');

      this._holdTimer = setTimeout(() => {
        this._holdTimer = null;
        activePointerId = null;
        btn.classList.remove('is-holding');
        this._pendingLongPressRelease = true;
        if (typeof window !== 'undefined') {
          const clearReleaseFlag = () => {
            setTimeout(() => { this._pendingLongPressRelease = false; }, 80);
          };
          window.addEventListener('pointerup', clearReleaseFlag, { once: true });
          window.addEventListener('pointercancel', clearReleaseFlag, { once: true });
          window.addEventListener('blur', clearReleaseFlag, { once: true });
        }
        this.toggleSoloChartKind(kind);
      }, 450);
    });

    btn.addEventListener('pointermove', (e) => {
      if (!this._holdTimer || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      if (Math.hypot((e.clientX || 0) - startX, (e.clientY || 0) - startY) > 10) {
        cancelHold();
      }
    });

    btn.addEventListener('pointerup', cancelHold);
    btn.addEventListener('pointercancel', cancelHold);
    btn.addEventListener('pointerleave', cancelHold);
    btn.addEventListener('contextmenu', (e) => {
      if (this._holdTimer || this._pendingLongPressRelease) {
        e.preventDefault();
      }
    });
  }

  bindCategoryFilterEvents() {
    const filtersEl = this.querySelector('.daily-chart-filters');
    filtersEl?.addEventListener('click', (e) => {
      if (this._pendingLongPressRelease) {
        this._pendingLongPressRelease = false;
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);

    this.querySelectorAll('.daily-chart-toggle-btn').forEach((btn) => {
      const kind = btn.dataset.kind;
      if (!kind) return;

      btn.addEventListener('click', (e) => {
        if (this._pendingLongPressRelease) {
          this._pendingLongPressRelease = false;
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        if (this.excludedChartKinds.has(kind)) {
          this.excludedChartKinds.delete(kind);
        } else {
          this.excludedChartKinds.add(kind);
        }
        this.render();
      });

      this.bindLongPressGesture(btn, kind);
    });
  }

  render() {
    this.clearHoldTimer();
    if (!this.isOpen) {
      this.innerHTML = '';
      return;
    }

    const prevScrollLeft = this.querySelector('#daily-chart-scroll')?.scrollLeft || 0;
    const prevCurrencyKey = this._renderedCurrencyKey;

    const hasAnyNonZeroItem = this.items.some((item) => (Number(item.price) || 0) !== 0);

    if (this.items.length === 0 || !hasAnyNonZeroItem) {
      this.syncChartSelection([]);
      this.selectedChartDate = null;
      this.syncChartDateSelection([]);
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
    let activeGroup = currencyGroups.find((g) => g.key === this.selectedCurrencyKey);
    if (!activeGroup) {
      activeGroup = currencyGroups[0];
      this.selectedCurrencyKey = activeGroup.key;
    }

    const scopedItems = activeGroup.items;
    const activeCurrency = activeGroup.currency;
    const kindBreakdown = this.computeBreakdown('kind', scopedItems);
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
            ${currencyGroups.map((g) => `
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
      </div>
    `;

    this._renderedCurrencyKey = activeGroup.key;
    const chartScrollEl = this.querySelector('#daily-chart-scroll');
    if (chartScrollEl && prevScrollLeft > 0 && prevCurrencyKey === activeGroup.key) {
      chartScrollEl.scrollLeft = prevScrollLeft;
    }

    this.querySelector('#btn-close-stats')?.addEventListener('click', () => this.toggle());
    this.querySelector('#btn-close-stats-sheet')?.addEventListener('click', () => this.close());

    this.querySelectorAll('.stats-currency-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.currencyKey;
        if (key && key !== this.selectedCurrencyKey) {
          this.selectedCurrencyKey = key;
          this.excludedChartKinds.clear();
          this.selectedChartDate = null;
          store.setChartSelectedKinds(null);
          store.setChartSelectedDate(null);
          this.render();
        }
      });
    });

    this.bindCategoryFilterEvents();

    this.querySelectorAll('.daily-bar-col.has-data').forEach((bar) => {
      bar.addEventListener('click', () => {
        const date = bar.dataset.chartDate;
        if (date) {
          this.selectedChartDate = this.selectedChartDate === date ? null : date;
          const nextDates = this.selectedChartDate
            ? resolveChartFilterDates(this.items, this.selectedChartDate, store.getState().chartSelectedKinds)
            : null;
          store.setChartSelectedDate(this.selectedChartDate, nextDates);
          this.render();
        }
      });
    });

    this.querySelector('#btn-clear-chart-date')?.addEventListener('click', () => {
      this.selectedChartDate = null;
      store.setChartSelectedDate(null);
      this.render();
    });
  }

  escape(str) {
    return escapeHtml(str);
  }
}

customElements.define('expense-stats', ExpenseStats);
