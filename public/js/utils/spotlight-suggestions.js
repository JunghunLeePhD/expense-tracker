/**
 * Pure Spotlight command-palette suggestion builders extracted from <expense-search>.
 */

import { resolveCurrencyOptions } from './format.js';
import {
  PREFIX_CATEGORY_MAP,
  SPOTLIGHT_FIELD_META,
  splitFilterOrTerms
} from './spotlight.js';

export function buildQuickChipSuggestions({ options = {}, selectedByField = {} } = {}) {
  const suggestions = [];
  const quickGroups = [
    { field: 'owner', label: '소유자', list: options.owners || [] },
    { field: 'kind', label: '분류', list: options.kinds || [] },
    { field: 'currency', label: '통화', list: resolveCurrencyOptions(options) },
    { field: 'method', label: '결제', list: options.methods || [] }
  ];
  for (const g of quickGroups) {
    const selectedSet = new Set(splitFilterOrTerms(selectedByField[g.field] || ''));
    for (const opt of g.list.slice(0, 6)) {
      suggestions.push({
        type: 'chip',
        field: g.field,
        label: g.label,
        value: opt,
        active: selectedSet.has(opt)
      });
    }
  }
  return { mode: 'quick-chips', items: suggestions.slice(0, 14) };
}

export function buildPrefixAutocompleteSuggestions(
  segment,
  { options = {}, prefixCategoryMap = PREFIX_CATEGORY_MAP, fieldMeta = SPOTLIGHT_FIELD_META } = {}
) {
  const colonIdx = String(segment || '').indexOf(':');
  if (colonIdx <= 0) return null;
  const prefix = segment.slice(0, colonIdx).toLowerCase();
  const targetField = prefixCategoryMap[prefix];
  if (!targetField) return null;

  const subQuery = segment.slice(colonIdx + 1).trim().toLowerCase();
  const pool = targetField === 'currency'
    ? resolveCurrencyOptions(options)
    : (options[`${targetField}s`] || []);

  const matched = pool
    .filter((opt) => !subQuery || opt.toLowerCase().includes(subQuery))
    .sort((a, b) => {
      if (!subQuery) return 0;
      const la = a.toLowerCase();
      const lb = b.toLowerCase();
      const sa = la === subQuery ? 0 : (la.startsWith(subQuery) ? 1 : 2);
      const sb = lb === subQuery ? 0 : (lb.startsWith(subQuery) ? 1 : 2);
      return sa - sb;
    })
    .slice(0, 8);

  return {
    mode: 'autocomplete',
    items: matched.map((opt) => ({
      type: 'add-filter',
      field: targetField,
      label: fieldMeta[targetField]?.label || targetField,
      value: opt
    }))
  };
}

export function buildPeriodSuggestions(lowerDraft, activePeriod = '') {
  if (activePeriod !== 'all' && ('전체'.includes(lowerDraft) || 'all'.includes(lowerDraft))) {
    return [{ type: 'set-period', period: 'all', label: '기간', value: '전체 기간 검색으로 전환' }];
  }
  if ('이번'.includes(lowerDraft) || 'today'.includes(lowerDraft) || 'month'.includes(lowerDraft)) {
    return [{ type: 'set-period', period: 'this-month', label: '기간', value: '이번 달만 보기' }];
  }
  if ('지난'.includes(lowerDraft)) {
    return [{ type: 'set-period', period: 'last-month', label: '기간', value: '지난 달 보기' }];
  }
  return [];
}

export function buildNumericPriceSuggestion(segment) {
  const numMatch = /^(?:>=)?(\d[\d,]*(?:\.\d+)?)$/.exec(segment);
  if (!numMatch || /^(19|20)\d{6}$/.test(numMatch[1])) return [];
  const cleaned = numMatch[1].replace(/,/g, '');
  return [{
    type: 'add-filter',
    field: 'price',
    label: '금액',
    value: cleaned,
    displayValue: `${Number(cleaned).toLocaleString()} 이상`
  }];
}

export function buildRankedCategorySuggestions(lowerDraft, options = {}) {
  const optionPools = [
    { field: 'kind', label: '분류', list: options.kinds || [] },
    { field: 'owner', label: '소유자', list: options.owners || [] },
    { field: 'method', label: '결제', list: options.methods || [] },
    { field: 'currency', label: '통화', list: resolveCurrencyOptions(options) }
  ];

  const ranked = [];
  for (const pool of optionPools) {
    for (const opt of pool.list) {
      const lowerOpt = opt.toLowerCase();
      if (lowerOpt.includes(lowerDraft)) {
        const score = lowerOpt === lowerDraft ? 0 : (lowerOpt.startsWith(lowerDraft) ? 1 : 2);
        ranked.push({
          score,
          suggestion: { type: 'add-filter', field: pool.field, label: pool.label, value: opt }
        });
      }
    }
  }
  ranked.sort((a, b) => a.score - b.score);
  return ranked.slice(0, 6).map((r) => r.suggestion);
}

export function computeSpotlightSuggestions({
  draft = '',
  options = {},
  activePeriod = '',
  selectedByField = {},
  prefixCategoryMap = PREFIX_CATEGORY_MAP,
  fieldMeta = SPOTLIGHT_FIELD_META
} = {}) {
  const trimmed = String(draft || '').trim();
  if (!trimmed) {
    return buildQuickChipSuggestions({ options, selectedByField });
  }

  const activeSegment = trimmed.split(',').pop().trim();
  const segmentForMatch = activeSegment || trimmed;
  const prefixResult = buildPrefixAutocompleteSuggestions(segmentForMatch, {
    options,
    prefixCategoryMap,
    fieldMeta
  });
  if (prefixResult) return prefixResult;

  const lowerDraft = segmentForMatch.toLowerCase();
  const suggestions = [
    ...buildPeriodSuggestions(lowerDraft, activePeriod),
    ...buildNumericPriceSuggestion(segmentForMatch),
    ...buildRankedCategorySuggestions(lowerDraft, options)
  ];

  return { mode: 'autocomplete', items: suggestions.slice(0, 8) };
}
