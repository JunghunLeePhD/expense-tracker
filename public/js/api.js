/**
 * Frontend API client for ExpenseTracker (PocketBase Go Backend).
 * Domain utilities are modularized in ./utils/*.js and re-exported here for backwards compatibility.
 */

import { normalizeSignedPrice, parsePrice, resolveItemCurrency, sanitizeOptionValue, serializeLinkedItemIds } from './utils/format.js';
import {
  getTodayLocalDate,
  getWeekdayIndex as _getWeekdayIndex,
  getKoreanWeekday as _getKoreanWeekday,
  formatDateWithWeekday as _formatDateWithWeekday
} from './utils/date.js';
import { buildFilterClauses } from './utils/spotlight.js';
import { exportDb, fileToBase64 } from './utils/csv.js';
import { createDemoSandbox, isDemoMode } from './demo-sandbox.js';

export { isDemoMode };

export * from './utils/format.js';
export * from './utils/date.js';
export * from './utils/installment.js';
export * from './utils/stats.js';
export * from './utils/spotlight.js';
export * from './utils/csv.js';
export * from './utils/form-helpers.js';
export * from './utils/updates.js';

export function getWeekdayIndex(dateStr = '') {
  return _getWeekdayIndex(dateStr);
}

export function getKoreanWeekday(dateStr = '', options = {}) {
  return _getKoreanWeekday(dateStr, options);
}

export function formatDateWithWeekday(dateStr = '', options = {}) {
  return _formatDateWithWeekday(dateStr, options);
}

/**
 * Filter policy reference (implemented in ./utils/spotlight.js):
 * - Categorical filters use `{ exact: true }` equality.
 * - Text search branches resolve operators via `const op = exact ? '=' : '~';`.
 */
async function requestJson(url, options = {}, defaultErrorPrefix = '요청 실패') {
  const res = await fetch(url, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error || data.message || (defaultErrorPrefix ? `${defaultErrorPrefix}: ${res.statusText}` : res.statusText);
    const err = new Error(msg);
    if (data.code) err.code = data.code;
    throw err;
  }
  return data;
}

function buildItemRecordPayload(item = {}, defaultDate = '') {
  const currencyVal = resolveItemCurrency(item);
  const rawPrice = parsePrice(item.price);
  const isCancellation = Boolean(item.is_cancellation) || rawPrice < 0;
  const price = normalizeSignedPrice(rawPrice, isCancellation);
  return {
    currency: currencyVal,
    country: currencyVal,
    date: item.date || defaultDate,
    kind: item.kind || '',
    method: item.method || '',
    owner: item.owner || '',
    price,
    memo: item.memo || '',
    is_cancellation: isCancellation,
    is_cancellation_confirmed: isCancellation ? Boolean(item.is_cancellation_confirmed) : false,
    is_unconfirmed: isCancellation ? false : Boolean(item.is_unconfirmed),
    linked_item_ids: serializeLinkedItemIds(item.linked_item_ids)
  };
}

/**
 * Return all matching items for CSV export, fetching remaining pages when truncated.
 */
export async function fetchAllItemsForExport(filters = {}, currentItems = [], pagination = {}, onProgress = null) {
  if (pagination?.hasMore) {
    return await api.getItems(filters, onProgress);
  }
  return Array.isArray(currentItems) ? currentItems : [];
}

let _demoSandbox = null;

function getDemoSandbox() {
  if (!_demoSandbox) {
    _demoSandbox = createDemoSandbox({
      fetchRealItems: async () => {
        const allItems = [];
        let page = 1;
        let totalPages = 1;
        while (page <= totalPages) {
          const params = new URLSearchParams({ sort: '-date,-id', page: String(page), perPage: '500' });
          const res = await fetch(`${api.baseUrl}/api/collections/items/records?${params.toString()}`, { cache: 'no-store' });
          if (!res.ok) throw new Error(`Failed to clone items: ${res.statusText}`);
          const data = await res.json();
          allItems.push(...(data.items || []));
          totalPages = data.totalPages || 1;
          page++;
        }
        return allItems;
      },
      fetchRealOptions: async () => {
        const res = await fetch(`${api.baseUrl}/api/collections/options/records?sort=category,sort_order,option&perPage=500`, { cache: 'no-store' });
        if (!res.ok) throw new Error(`Failed to clone options: ${res.statusText}`);
        const data = await res.json();
        return data.items || [];
      }
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => _demoSandbox?.clearMemory?.());
    }
  }
  return _demoSandbox;
}

export const api = {
  baseUrl: '',

  async resetDemoSandbox() {
    if (!isDemoMode()) return null;
    return getDemoSandbox().resetFromSource();
  },

  clearDemoSandbox() {
    _demoSandbox?.clearMemory?.();
  },

  downloadDb() {
    exportDb();
  },

  async getUpdates() {
    try {
      const res = await fetch(`${api.baseUrl}/api/updates`, { cache: 'no-store' });
      if (!res.ok) return { updates: [], latestVersion: null };
      const data = await res.json();
      const updates = Array.isArray(data?.updates) ? data.updates : [];
      return {
        updates,
        latestVersion: data?.latestVersion || (updates[0]?.version || null)
      };
    } catch {
      return { updates: [], latestVersion: null };
    }
  },

  async getItemCount() {
    if (isDemoMode()) return getDemoSandbox().getItemCount();
    try {
      const res = await fetch(`${api.baseUrl}/api/collections/items/records?perPage=1`, { cache: 'no-store' });
      if (!res.ok) return 0;
      const data = await res.json();
      return data.totalItems || 0;
    } catch {
      return 0;
    }
  },

  async getUnconfirmedCancellationCount(signal = null) {
    if (isDemoMode()) return getDemoSandbox().getUnconfirmedCancellationCount();
    try {
      const filterClauses = buildFilterClauses({ cancelStatus: 'unconfirmed' });
      const params = new URLSearchParams({
        perPage: '1',
        fields: 'id'
      });
      if (filterClauses.length > 0) {
        params.append('filter', filterClauses.join(' && '));
      }
      const fetchOptions = signal ? { signal, cache: 'no-store' } : { cache: 'no-store' };
      const res = await fetch(`${api.baseUrl}/api/collections/items/records?${params.toString()}`, fetchOptions);
      if (!res.ok) return null;
      const data = await res.json();
      return typeof data.totalItems === 'number' ? data.totalItems : null;
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      return null;
    }
  },

  async resetData(mode = 'clear_items') {
    if (isDemoMode()) return getDemoSandbox().resetData(mode);
    return requestJson(`${api.baseUrl}/api/reset-data`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode })
    }, '데이터 초기화 실패');
  },

  async getItemsPage(filters = {}, page = 1, perPage = 1000, sort = '-date,-id', signal = null) {
    if (isDemoMode()) return getDemoSandbox().getItemsPage(filters, page, perPage, sort);
    const filterClauses = buildFilterClauses(filters);
    const params = new URLSearchParams({
      sort: sort || '-date,-id',
      page: String(page || 1),
      perPage: String(perPage || 1000)
    });
    if (filterClauses.length > 0) {
      params.append('filter', filterClauses.join(' && '));
    }

    const fetchOptions = signal ? { signal, cache: 'no-store' } : { cache: 'no-store' };
    const res = await fetch(`${api.baseUrl}/api/collections/items/records?${params.toString()}`, fetchOptions);
    if (!res.ok) throw new Error(`Failed to fetch items: ${res.statusText}`);
    const data = await res.json();

    return {
      items: data.items || [],
      page: data.page || page,
      perPage: data.perPage || perPage,
      totalItems: data.totalItems !== undefined ? data.totalItems : (data.items?.length || 0),
      totalPages: data.totalPages || 1
    };
  },

  async getItems(filters = {}, onProgress = null, signal = null) {
    if (isDemoMode()) return getDemoSandbox().getItems(filters, onProgress);
    let page = 1;
    const perPage = 1000;
    const allItems = [];
    let totalPages = 1;
    let totalItems = 0;

    if (onProgress) {
      onProgress({ loaded: 0, total: 0, percent: 0, page: 0, totalPages: 1, status: 'started' });
    }

    while (page <= totalPages) {
      if (signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }

      const res = await this.getItemsPage(filters, page, perPage, '-date,-id', signal);
      allItems.push(...res.items);
      totalPages = res.totalPages;
      totalItems = res.totalItems;

      const percent = totalItems > 0 ? Math.min(100, Math.round((allItems.length / totalItems) * 100)) : 100;
      if (onProgress) {
        onProgress({
          loaded: allItems.length,
          total: totalItems,
          percent,
          page,
          totalPages,
          status: page >= totalPages ? 'completed' : 'loading'
        });
      }

      if (page >= totalPages) break;
      page++;
    }

    return allItems;
  },

  async getItem(id) {
    if (isDemoMode()) return getDemoSandbox().getItem(id);
    const res = await fetch(`${api.baseUrl}/api/collections/items/records/${id}`);
    if (!res.ok) throw new Error(`Failed to fetch item ${id}`);
    return res.json();
  },

  async addItem(item) {
    if (isDemoMode()) return getDemoSandbox().addItem(buildItemRecordPayload(item, getTodayLocalDate()));
    return requestJson(`${api.baseUrl}/api/collections/items/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildItemRecordPayload(item, getTodayLocalDate()))
    }, '');
  },

  async updateItem(id, item) {
    if (isDemoMode()) return getDemoSandbox().updateItem(id, buildItemRecordPayload(item, ''));
    return requestJson(`${api.baseUrl}/api/collections/items/records/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildItemRecordPayload(item, ''))
    }, '');
  },

  async updateItemLinkedIds(id, linkedItemIds) {
    if (isDemoMode()) return getDemoSandbox().updateItemLinkedIds(id, linkedItemIds);
    return requestJson(`${api.baseUrl}/api/collections/items/records/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        linked_item_ids: serializeLinkedItemIds(linkedItemIds)
      })
    }, '');
  },

  async toggleCancellationConfirmed(id, confirmed) {
    if (isDemoMode()) return getDemoSandbox().toggleCancellationConfirmed(id, confirmed);
    return requestJson(`${api.baseUrl}/api/collections/items/records/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        is_cancellation_confirmed: Boolean(confirmed)
      })
    }, '');
  },

  async toggleItemUnconfirmed(id, unconfirmed) {
    if (isDemoMode()) return getDemoSandbox().toggleItemUnconfirmed(id, unconfirmed);
    return requestJson(`${api.baseUrl}/api/collections/items/records/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        is_unconfirmed: Boolean(unconfirmed)
      })
    }, '');
  },

  async deleteItem(id) {
    if (isDemoMode()) return getDemoSandbox().deleteItem(id);
    const res = await fetch(`${api.baseUrl}/api/collections/items/records/${id}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error(`Failed to delete item: ${res.statusText}`);
    return { success: true, id };
  },

  async addInstallment(data) {
    if (isDemoMode()) return getDemoSandbox().addInstallment(data);
    const currencyVal = resolveItemCurrency(data);
    const payload = {
      currency: currencyVal,
      country: currencyVal,
      date: data.date || getTodayLocalDate(),
      kind: data.kind || '',
      method: data.method || '',
      owner: data.owner || '',
      totalPrice: data.totalPrice,
      ...(data.firstMonthPrice !== undefined ? { firstMonthPrice: data.firstMonthPrice } : {}),
      monthlyPrice: data.monthlyPrice,
      months: Number(data.months),
      memo: data.memo || '',
      ...(data.replaceItemId ? { replaceItemId: data.replaceItemId } : {})
    };

    return requestJson(`${api.baseUrl}/api/installments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, '');
  },

  async deleteInstallment({ id, groupId, scope = 'single', fromIndex }) {
    if (isDemoMode()) return getDemoSandbox().deleteInstallment({ id, groupId, scope, fromIndex });
    return requestJson(`${api.baseUrl}/api/installments/delete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, groupId, scope, fromIndex })
    }, '');
  },

  async getOptions() {
    if (isDemoMode()) return getDemoSandbox().getOptions();
    const res = await fetch(`${api.baseUrl}/api/collections/options/records?sort=category,sort_order,option&perPage=500`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`Failed to fetch options: ${res.statusText}`);
    const data = await res.json();
    return data.items || [];
  },

  async addOption(category, option, sortOrder = 0) {
    const sanitizedOption = sanitizeOptionValue(option);
    if (!sanitizedOption) {
      throw new Error('유효한 옵션 이름을 입력하세요.');
    }
    if (isDemoMode()) return getDemoSandbox().addOption(category, sanitizedOption, sortOrder);
    const payload = {
      category: category.charAt(0).toUpperCase() + category.slice(1),
      option: sanitizedOption
    };
    if (Number(sortOrder) > 0) {
      payload.sort_order = Number(sortOrder);
    }
    return requestJson(`${api.baseUrl}/api/collections/options/records`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, '');
  },

  async reorderOptions(updates = []) {
    if (isDemoMode()) return getDemoSandbox().reorderOptions(updates);
    const valid = (Array.isArray(updates) ? updates : []).filter(
      (u) => u && u.id && Number.isFinite(Number(u.sort_order))
    );
    if (valid.length === 0) return [];
    return Promise.all(
      valid.map((u) =>
        requestJson(`${api.baseUrl}/api/collections/options/records/${encodeURIComponent(u.id)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sort_order: Number(u.sort_order) })
        }, '옵션 순서 변경 실패')
      )
    );
  },

  async deleteOption(id) {
    if (isDemoMode()) return getDemoSandbox().deleteOption(id);
    if (!id || id === 'NaN' || id === 'undefined') {
      throw new Error(`유효하지 않은 옵션 ID입니다 (${id}). 브라우저를 새로고침(Cmd+Shift+R)해 주세요.`);
    }
    const res = await fetch(`${api.baseUrl}/api/collections/options/records/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || res.statusText);
    }
    return { success: true, id };
  },

  async migrateDbFile(file) {
    const formData = new FormData();
    formData.append('file', file);
    return requestJson('/api/migrate-legacy', {
      method: 'POST',
      body: formData
    }, '마이그레이션 실패');
  },

  async migrateFromLegacyDb(path = './data/db.sqlite') {
    return requestJson('/api/migrate-legacy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path })
    }, '마이그레이션 실패');
  },

  async importLegacyData({ items = [], options = [] }) {
    if (isDemoMode()) return getDemoSandbox().importLegacyData({ items, options });
    return requestJson('/api/migrate-legacy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, options })
    }, '데이터 가져오기 실패');
  },

  async getAiSettings() {
    return requestJson(`${api.baseUrl}/api/ai/settings`, {}, 'AI 설정 조회 실패');
  },

  async saveAiSettings({ apiKey, clearApiKey = false, model, prompt } = {}) {
    if (isDemoMode()) {
      throw new Error('데모 모드에서는 AI 설정을 변경할 수 없습니다.');
    }
    const payload = { clearApiKey: Boolean(clearApiKey) };
    if (apiKey !== undefined) payload.apiKey = apiKey;
    if (model !== undefined) payload.model = model;
    if (prompt !== undefined) payload.prompt = prompt;

    return requestJson(`${api.baseUrl}/api/ai/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 'AI 설정 저장 실패');
  },

  async testAiConnection({ apiKey, model } = {}) {
    const payload = {};
    if (apiKey !== undefined && String(apiKey).trim() !== '') {
      payload.apiKey = String(apiKey).trim();
    }
    if (model !== undefined && String(model).trim() !== '') {
      payload.model = String(model).trim();
    }

    return requestJson(`${api.baseUrl}/api/ai/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 'AI 연결 테스트 실패');
  },

  async analyzeWithAi({ inputType = 'image', file = null, text = '' } = {}) {
    const formData = new FormData();
    formData.append('inputType', inputType);
    if (file) {
      formData.append('file', file);
      if (file.type) {
        formData.append('mimeType', file.type);
      }
      if (inputType === 'image' && typeof FileReader !== 'undefined') {
        try {
          const base64 = await fileToBase64(file);
          if (base64) {
            formData.append('imageBase64', base64);
          }
        } catch (_) {}
      }
    }
    if (text) {
      formData.append('text', text);
    }

    return requestJson(`${api.baseUrl}/api/ai/analyze`, {
      method: 'POST',
      body: formData
    }, 'AI 분석 실패');
  },

  // Realtime Server-Sent Events (SSE) synchronization across multiple devices
  subscribeRealtime(onMessage, onStatusChange = null, onCatchup = null) {
    if (isDemoMode()) {
      if (onStatusChange) onStatusChange('connected');
      return () => {};
    }
    if (typeof EventSource === 'undefined') {
      console.warn('[PocketBase SSE] EventSource not supported in this environment');
      return () => {};
    }

    let eventSource = null;
    let isDisposed = false;
    let hasConnectedBefore = false;
    let reconnectTimer = null;
    const subscriptions = ['items/*', 'options/*'];

    const clearReconnectTimer = () => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const scheduleReconnect = (delayMs = 2000) => {
      if (isDisposed || reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (!isDisposed) {
          connect();
        }
      }, delayMs);
    };

    const handleEventData = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (onMessage) onMessage(data, e.type);
      } catch (err) {
        console.error('[PocketBase SSE] Event payload parse error:', err);
      }
    };

    const connect = () => {
      if (isDisposed) return;
      clearReconnectTimer();
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
        eventSource = null;
      }

      if (onStatusChange) onStatusChange('connecting');

      try {
        const es = new EventSource(`${api.baseUrl}/api/realtime`);
        eventSource = es;

        es.addEventListener('PB_CONNECT', async (e) => {
          if (isDisposed || eventSource !== es) return;
          try {
            const { clientId } = JSON.parse(e.data);
            const res = await fetch(`${api.baseUrl}/api/realtime`, {
              method: 'POST',
              cache: 'no-store',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ clientId, subscriptions })
            });

            if (!res.ok) {
              throw new Error(`Realtime subscription failed: ${res.statusText}`);
            }

            if (isDisposed || eventSource !== es) return;
            const isReconnect = hasConnectedBefore;
            hasConnectedBefore = true;
            console.log('[PocketBase SSE] Realtime multi-device sync connected!');
            if (onStatusChange) onStatusChange('connected');
            if (isReconnect && onCatchup) {
              onCatchup();
            }
          } catch (err) {
            if (isDisposed || eventSource !== es) return;
            console.warn('[PocketBase SSE] Subscription setup error, retrying...', err);
            try { es.close(); } catch (_) {}
            if (eventSource === es) {
              eventSource = null;
            }
            if (onStatusChange) onStatusChange('reconnecting');
            scheduleReconnect();
          }
        });

        es.addEventListener('items/*', handleEventData);
        es.addEventListener('options/*', handleEventData);
        es.addEventListener('message', handleEventData);

        es.onerror = (err) => {
          if (isDisposed || eventSource !== es) return;
          console.warn('[PocketBase SSE] Connection error, reconnecting...', err);
          if (onStatusChange) onStatusChange('reconnecting');
          if (es.readyState === EventSource.CLOSED) {
            eventSource = null;
            scheduleReconnect();
          }
        };
      } catch (err) {
        console.warn('[PocketBase SSE] Failed to initialize EventSource:', err);
        if (onStatusChange) onStatusChange('disconnected');
        scheduleReconnect(3000);
      }
    };

    connect();

    const triggerCatchup = () => {
      if (isDisposed) return;
      if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
        connect();
      }
      if (onCatchup) {
        onCatchup();
      }
    };

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerCatchup();
      }
    };

    const handleOnline = () => {
      triggerCatchup();
    };

    const handlePageShow = (e) => {
      if (e?.persisted || (typeof document !== 'undefined' && document.visibilityState === 'visible')) {
        triggerCatchup();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
      window.addEventListener('pageshow', handlePageShow);
    }

    return () => {
      isDisposed = true;
      clearReconnectTimer();
      if (eventSource) {
        try { eventSource.close(); } catch (_) {}
        eventSource = null;
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('pageshow', handlePageShow);
      }
      if (onStatusChange) onStatusChange('disconnected');
    };
  }
};
