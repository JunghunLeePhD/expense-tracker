/**
 * Client-side in-memory Demo Sandbox for ExpenseTracker.
 * Clones real PocketBase items & options into tab-scoped memory so users can
 * experiment freely without mutating or risking original database records.
 * All cloned data is discarded automatically when the page/tab closes.
 */

import { isItemUnconfirmed, normalizeSignedPrice, parsePrice, resolveItemCurrency, serializeLinkedItemIds } from './utils/format.js';
import { computeInstallmentSchedule } from './utils/installment.js';
import { matchesSpotlightItem } from './utils/spotlight.js';

export function isDemoMode() {
  if (typeof window === 'undefined') return false;
  if (window.__EXPENSE_DEMO_MODE__ === true) return true;
  try {
    const params = new URLSearchParams(window.location.search || '');
    const demoParam = String(params.get('demo') || '').trim().toLowerCase();
    if (demoParam === '1' || demoParam === 'true') return true;
    const pathname = String(window.location.pathname || '');
    return pathname === '/demo' || pathname === '/demo/' || pathname.startsWith('/demo/') || pathname.endsWith('/demo.html');
  } catch {
    return false;
  }
}

function generateDemoId(prefix = 'demo') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function cloneRecord(rec) {
  return JSON.parse(JSON.stringify(rec));
}

function sortItems(items, sort = '-date,-id') {
  const tokens = String(sort || '-date,-id').split(',').map((t) => t.trim()).filter(Boolean);
  return [...items].sort((a, b) => {
    for (const token of tokens) {
      const desc = token.startsWith('-');
      const field = token.replace(/^[+-]/, '');
      const valA = field === 'price' ? (Number(a?.[field]) || 0) : String(a?.[field] ?? '');
      const valB = field === 'price' ? (Number(b?.[field]) || 0) : String(b?.[field] ?? '');
      if (valA < valB) return desc ? 1 : -1;
      if (valA > valB) return desc ? -1 : 1;
    }
    return 0;
  });
}

function sortOptions(options) {
  return [...options].sort((a, b) => {
    const catDiff = String(a?.category || '').localeCompare(String(b?.category || ''));
    if (catDiff !== 0) return catDiff;
    const orderDiff = (Number(a?.sort_order) || 0) - (Number(b?.sort_order) || 0);
    if (orderDiff !== 0) return orderDiff;
    return String(a?.option || a?.value || '').localeCompare(String(b?.option || b?.value || ''));
  });
}

export function createDemoSandbox({ fetchRealItems, fetchRealOptions } = {}) {
  let initialized = false;
  let initPromise = null;
  let items = [];
  let options = [];

  async function ensureInitialized() {
    if (initialized) return;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      const [rawItems, rawOptions] = await Promise.all([
        typeof fetchRealItems === 'function' ? fetchRealItems() : Promise.resolve([]),
        typeof fetchRealOptions === 'function' ? fetchRealOptions() : Promise.resolve([])
      ]);
      items = Array.isArray(rawItems) ? rawItems.map(cloneRecord) : [];
      options = Array.isArray(rawOptions) ? rawOptions.map(cloneRecord) : [];
      initialized = true;
      initPromise = null;
    })();
    return initPromise;
  }

  async function resetFromSource() {
    initialized = false;
    initPromise = null;
    await ensureInitialized();
    return { itemCount: items.length, optionCount: options.length };
  }

  function clearMemory() {
    items = [];
    options = [];
    initialized = false;
    initPromise = null;
  }

  function filterItems(filters = {}) {
    return items.filter((item) => matchesSpotlightItem(item, filters));
  }

  return {
    ensureInitialized,
    resetFromSource,
    clearMemory,

    getStateSnapshot() {
      return { initialized, itemCount: items.length, optionCount: options.length };
    },

    async getItemCount() {
      await ensureInitialized();
      return items.length;
    },

    async getUnconfirmedCancellationCount() {
      await ensureInitialized();
      return items.filter(isItemUnconfirmed).length;
    },

    async getItemsPage(filters = {}, page = 1, perPage = 1000, sort = '-date,-id') {
      await ensureInitialized();
      const matched = sortItems(filterItems(filters), sort);
      const totalItems = matched.length;
      const safePerPage = Math.max(1, Number(perPage) || 1000);
      const totalPages = Math.max(1, Math.ceil(totalItems / safePerPage));
      const safePage = Math.max(1, Math.min(Number(page) || 1, totalPages));
      const start = (safePage - 1) * safePerPage;
      return {
        items: matched.slice(start, start + safePerPage).map(cloneRecord),
        page: safePage,
        perPage: safePerPage,
        totalItems,
        totalPages
      };
    },

    async getItems(filters = {}, onProgress = null) {
      await ensureInitialized();
      const matched = sortItems(filterItems(filters), '-date,-id');
      if (onProgress) {
        onProgress({
          loaded: matched.length,
          total: matched.length,
          percent: 100,
          page: 1,
          totalPages: 1,
          status: 'completed'
        });
      }
      return matched.map(cloneRecord);
    },

    async getItem(id) {
      await ensureInitialized();
      const found = items.find((it) => it.id === id);
      if (!found) throw new Error('Item not found in demo sandbox');
      return cloneRecord(found);
    },

    async addItem(payload) {
      await ensureInitialized();
      const rec = {
        ...cloneRecord(payload),
        id: generateDemoId('demo_item'),
        created: new Date().toISOString(),
        updated: new Date().toISOString()
      };
      items.unshift(rec);
      return cloneRecord(rec);
    },

    async updateItem(id, payload) {
      await ensureInitialized();
      const idx = items.findIndex((it) => it.id === id);
      if (idx < 0) throw new Error('Item not found in demo sandbox');
      items[idx] = {
        ...items[idx],
        ...cloneRecord(payload),
        id,
        updated: new Date().toISOString()
      };
      return cloneRecord(items[idx]);
    },

    async updateItemLinkedIds(id, linkedItemIds) {
      return this.updateItem(id, { linked_item_ids: serializeLinkedItemIds(linkedItemIds) });
    },

    async toggleCancellationConfirmed(id, confirmed) {
      return this.updateItem(id, { is_cancellation_confirmed: Boolean(confirmed) });
    },

    async toggleItemUnconfirmed(id, unconfirmed) {
      return this.updateItem(id, { is_unconfirmed: Boolean(unconfirmed) });
    },

    async deleteItem(id) {
      await ensureInitialized();
      items = items.filter((it) => it.id !== id);
      return { success: true, id };
    },

    async addInstallment(data) {
      await ensureInitialized();
      const totalPrice = parsePrice(data.totalPrice ?? data.price);
      const months = Number(data.months) || 1;
      const schedule = computeInstallmentSchedule({
        startDate: data.date,
        totalPrice,
        months,
        firstMonthPrice: data.firstMonthPrice,
        monthlyPrice: data.monthlyPrice
      });
      if (!schedule.valid) {
        throw new Error(schedule.error || 'Invalid installment schedule');
      }
      const groupId = generateDemoId('inst');
      const currencyVal = resolveItemCurrency(data);
      const createdRecords = schedule.entries.map((entry, idx) => {
        const rec = {
          id: generateDemoId('demo_item'),
          currency: currencyVal,
          country: currencyVal,
          date: entry.date,
          kind: data.kind || '',
          method: data.method || '',
          owner: data.owner || '',
          price: normalizeSignedPrice(entry.price, false),
          memo: data.memo || '',
          installment_group: groupId,
          installment_index: idx + 1,
          installment_total: months,
          installment_total_price: totalPrice,
          is_cancellation: false,
          is_cancellation_confirmed: false,
          is_unconfirmed: false,
          linked_item_ids: '',
          created: new Date().toISOString(),
          updated: new Date().toISOString()
        };
        items.unshift(rec);
        return cloneRecord(rec);
      });
      return { success: true, months, groupId, items: createdRecords };
    },

    async deleteInstallment({ id, groupId, scope = 'single', fromIndex } = {}) {
      await ensureInitialized();
      const before = items.length;
      if (scope === 'single' && id) {
        items = items.filter((it) => it.id !== id);
      } else if (scope === 'from_here' && groupId) {
        const minIdx = Number(fromIndex) || 1;
        items = items.filter((it) => !(it.installment_group === groupId && Number(it.installment_index) >= minIdx));
      } else if (groupId) {
        items = items.filter((it) => it.installment_group !== groupId);
      }
      return { success: true, deletedCount: before - items.length };
    },

    async getOptions() {
      await ensureInitialized();
      return sortOptions(options).map(cloneRecord);
    },

    async addOption(category, optionVal, sortOrder = 0) {
      await ensureInitialized();
      const rec = {
        id: generateDemoId('demo_opt'),
        category: String(category || '').charAt(0).toUpperCase() + String(category || '').slice(1),
        option: optionVal,
        sort_order: Number(sortOrder) || 0,
        created: new Date().toISOString(),
        updated: new Date().toISOString()
      };
      options.push(rec);
      return cloneRecord(rec);
    },

    async reorderOptions(updates = []) {
      await ensureInitialized();
      const byId = new Map(updates.map((u) => [u.id, Number(u.sort_order) || 0]));
      options = options.map((opt) => (
        byId.has(opt.id) ? { ...opt, sort_order: byId.get(opt.id) } : opt
      ));
      return { success: true, updated: updates.length };
    },

    async deleteOption(id) {
      await ensureInitialized();
      options = options.filter((opt) => opt.id !== id);
      return { success: true, id };
    },

    async resetData(mode = 'clear_items') {
      await ensureInitialized();
      items = [];
      if (mode === 'clear_all') {
        options = [];
      }
      return { success: true, mode };
    },

    async importLegacyData({ items: incomingItems = [], options: incomingOptions = [] } = {}) {
      await ensureInitialized();
      let importedCount = 0;
      for (const item of incomingItems) {
        await this.addItem(item);
        importedCount++;
      }
      let addedOptions = 0;
      for (const opt of incomingOptions) {
        const optVal = opt.option ?? opt.value ?? '';
        const exists = options.some((o) => o.category === opt.category && (o.option ?? o.value) === optVal);
        if (!exists && optVal) {
          await this.addOption(opt.category, optVal, opt.sort_order || 0);
          addedOptions++;
        }
      }
      return { success: true, importedCount, addedOptions, skippedCount: 0 };
    }
  };
}
