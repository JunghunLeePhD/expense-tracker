/**
 * Pure category-options sorting, reordering, and HTML rendering helpers for <expense-options>.
 */

import { escapeHtml } from './format.js';

export const OPTION_CATEGORY_DEFS = [
  { key: 'Currency', icon: '💱', label: 'Currency (통화)', match: (c) => c === 'currency' || c === 'country' },
  { key: 'Kind', icon: '🏷️', label: 'Kind (분류)', match: (c) => c === 'kind' },
  { key: 'Method', icon: '💳', label: 'Method (결제수단)', match: (c) => c === 'method' },
  { key: 'Owner', icon: '👤', label: 'Owner (소유자)', match: (c) => c === 'owner' }
];

export function getSortedCategoryOptions(options = [], categoryKey = '') {
  const cat = OPTION_CATEGORY_DEFS.find((c) => c.key === categoryKey);
  if (!cat) return [];
  return (Array.isArray(options) ? options : [])
    .filter((o) => o.category && cat.match(o.category.toLowerCase()))
    .sort((a, b) => {
      const orderA = Number(a?.sort_order) > 0 ? Number(a.sort_order) : Number.MAX_SAFE_INTEGER;
      const orderB = Number(b?.sort_order) > 0 ? Number(b.sort_order) : Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) return orderA - orderB;
      return String(a?.option || '').localeCompare(String(b?.option || ''));
    });
}

export function computeReorderedOptionUpdates(reorderedItems = []) {
  if (!Array.isArray(reorderedItems) || reorderedItems.length === 0) {
    return { orderMap: new Map(), updates: [] };
  }
  const orderMap = new Map();
  const updates = [];
  reorderedItems.forEach((item, idx) => {
    const nextOrder = idx + 1;
    orderMap.set(item.id, nextOrder);
    if (Number(item.sort_order) !== nextOrder) {
      updates.push({ id: item.id, sort_order: nextOrder });
    }
  });
  return { orderMap, updates };
}

export function reorderCategoryOptionList(items = [], draggedId, targetId) {
  if (!draggedId || !targetId || draggedId === targetId) return null;
  const fromIdx = items.findIndex((o) => o.id === draggedId);
  const toIdx = items.findIndex((o) => o.id === targetId);
  if (fromIdx === -1 || toIdx === -1) return null;

  const reordered = [...items];
  const [moved] = reordered.splice(fromIdx, 1);
  reordered.splice(toIdx, 0, moved);
  return reordered;
}

export function renderOptionCategoriesHtml(options = []) {
  return OPTION_CATEGORY_DEFS.map((cat) => {
    const itemsInCat = getSortedCategoryOptions(options, cat.key);
    return `
      <div class="option-category-block ai-section-card">
        <div class="ai-section-header">
          <h4 class="category-title ai-section-title">${cat.icon} ${cat.label}</h4>
          <span class="ai-section-badge">${itemsInCat.length}개</span>
        </div>
        <div class="option-chips">
          ${itemsInCat.map((o, idx) => `
            <span class="option-chip${idx === 0 ? ' is-default' : ''}" draggable="true" data-option-id="${o.id}" data-option-category="${cat.key}">
              ${idx === 0 ? '<span class="chip-default-badge" title="추가창 기본값">기본</span>' : ''}
              <span class="chip-label">${escapeHtml(o.option)}</span>
              <button type="button" class="chip-delete" data-delete-option-id="${o.id}" data-option-name="${escapeHtml(o.option)}" aria-label="${escapeHtml(o.option)} 삭제" title="삭제">&times;</button>
            </span>
          `).join('')}
          ${itemsInCat.length === 0 ? '<span class="empty-note">항목 없음</span>' : ''}
        </div>
      </div>
    `;
  }).join('');
}
