/**
 * Frontend API client for ExpenseTracker (PocketBase Go Backend)
 */

export function parsePrice(price) {
  if (typeof price === 'number') return price;
  if (!price) return 0;
  return String(price)
    .trim()
    .split(/\s+/)
    .map((val) => Number.parseFloat(val) || 0)
    .reduce((acc, val) => acc + val, 0);
}

/**
 * Export items to CSV with UTF-8 BOM for Excel compatibility
 */
export function exportToCsv(items, filename = 'expenses.csv') {
  if (!items || items.length === 0) {
    alert('내보낼 지출 내역이 없습니다.');
    return;
  }

  const headers = ['날짜', '국가', '분류', '결제수단', '소유자', '금액', '메모'];
  const rows = items.map(item => [
    item.date || '',
    `"${String(item.country || '').replace(/"/g, '""')}"`,
    `"${String(item.kind || '').replace(/"/g, '""')}"`,
    `"${String(item.method || '').replace(/"/g, '""')}"`,
    `"${String(item.owner || '').replace(/"/g, '""')}"`,
    Number(item.price) || 0,
    `"${String(item.memo || '').replace(/"/g, '""')}"`
  ]);

  const csvRows = [headers.join(','), ...rows.map(r => r.join(','))];
  const csvContent = '\uFEFF' + csvRows.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Export full JSON snapshot backup of items & options
 */
export async function exportBackupJson(filename) {
  const [items, options] = await Promise.all([
    api.getItems({}, false),
    api.getOptions()
  ]);
  const backup = {
    app: 'ExpenseTracker',
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    totalItems: items.length,
    totalOptions: options.length,
    items,
    options
  };
  const jsonStr = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename || `expenses_backup_${new Date().toISOString().split('T')[0]}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return backup;
}

export const api = {
  // Items
  async getItems(filters = {}, limit = 'true') {
    const filterClauses = [];

    // Country (supports two space-separated words)
    if (filters.country && filters.country.trim()) {
      const parts = filters.country.trim().split(/\s+/);
      const orClauses = parts.map(p => `country ~ '${p.replace(/'/g, "\\'")}'`);
      filterClauses.push(`(${orClauses.join(' || ')})`);
    }

    // Kind (supports two space-separated words)
    if (filters.kind && filters.kind.trim()) {
      const parts = filters.kind.trim().split(/\s+/);
      const orClauses = parts.map(p => `kind ~ '${p.replace(/'/g, "\\'")}'`);
      filterClauses.push(`(${orClauses.join(' || ')})`);
    }

    // Method (supports two space-separated words)
    if (filters.method && filters.method.trim()) {
      const parts = filters.method.trim().split(/\s+/);
      const orClauses = parts.map(p => `method ~ '${p.replace(/'/g, "\\'")}'`);
      filterClauses.push(`(${orClauses.join(' || ')})`);
    }

    // Owner
    if (filters.owner && filters.owner.trim()) {
      filterClauses.push(`owner ~ '${filters.owner.trim().replace(/'/g, "\\'")}'`);
    }

    // Memo (supports two space-separated words)
    if (filters.memo && filters.memo.trim()) {
      const parts = filters.memo.trim().split(/\s+/);
      const orClauses = parts.map(p => `memo ~ '${p.replace(/'/g, "\\'")}'`);
      filterClauses.push(`(${orClauses.join(' || ')})`);
    }

    // Date range
    if (filters.date && filters.date.trim()) {
      const dateParts = filters.date.trim().split(/\s+/);
      if (dateParts.length === 1) {
        filterClauses.push(`date >= '${dateParts[0]}'`);
      } else if (dateParts.length >= 2) {
        filterClauses.push(`date >= '${dateParts[0]}' && date <= '${dateParts[1]}'`);
      }
    }

    // Price range
    if (filters.price !== undefined && String(filters.price).trim() !== '') {
      const priceParts = String(filters.price).trim().split(/\s+/);
      if (priceParts.length === 1 && !isNaN(Number(priceParts[0]))) {
        filterClauses.push(`price >= ${Number(priceParts[0])}`);
      } else if (priceParts.length >= 2) {
        const pMin = Number(priceParts[0]) || 0;
        const pMax = Number(priceParts[1]) || 999999999;
        filterClauses.push(`price >= ${pMin} && price <= ${pMax}`);
      }
    }

    const perPage = (limit === 'true' || limit === true || limit === '1') ? 1000 : 50000;
    const params = new URLSearchParams({
      sort: '-date,-created',
      perPage: String(perPage)
    });

    if (filterClauses.length > 0) {
      params.append('filter', filterClauses.join(' && '));
    }

    const res = await fetch(`/api/collections/items/records?${params.toString()}`);
    if (!res.ok) throw new Error(`Failed to fetch items: ${res.statusText}`);
    const data = await res.json();
    return data.items || [];
  },

  async getItem(id) {
    const res = await fetch(`/api/collections/items/records/${id}`);
    if (!res.ok) throw new Error(`Failed to fetch item ${id}`);
    return res.json();
  },

  async addItem(item) {
    const payload = {
      country: item.country || '',
      date: item.date || new Date().toISOString().split('T')[0],
      kind: item.kind || '',
      method: item.method || '',
      owner: item.owner || '',
      price: parsePrice(item.price),
      memo: item.memo || ''
    };

    const res = await fetch('/api/collections/items/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || res.statusText);
    }
    return res.json();
  },

  async updateItem(id, item) {
    const payload = {
      country: item.country || '',
      date: item.date || '',
      kind: item.kind || '',
      method: item.method || '',
      owner: item.owner || '',
      price: parsePrice(item.price),
      memo: item.memo || ''
    };

    const res = await fetch(`/api/collections/items/records/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || res.statusText);
    }
    return res.json();
  },

  async deleteItem(id) {
    const res = await fetch(`/api/collections/items/records/${id}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error(`Failed to delete item: ${res.statusText}`);
    return { success: true, id };
  },

  // Options
  async getOptions() {
    const res = await fetch('/api/collections/options/records?sort=category,option&perPage=500');
    if (!res.ok) throw new Error(`Failed to fetch options: ${res.statusText}`);
    const data = await res.json();
    return data.items || [];
  },

  async addOption(category, option) {
    const res = await fetch('/api/collections/options/records', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: category.charAt(0).toUpperCase() + category.slice(1),
        option: option.trim()
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || res.statusText);
    }
    return res.json();
  },

  async deleteOption(id) {
    if (!id || id === 'NaN' || id === 'undefined') {
      throw new Error(`유효하지 않은 옵션 ID입니다 (${id}). 브라우저를 새로고침(Cmd+Shift+R)해 주세요.`);
    }
    const res = await fetch(`/api/collections/options/records/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || res.statusText);
    }
    return { success: true, id };
  },

  // Legacy Data Migration
  async migrateFromLegacyDb(path = './data/db.sqlite') {
    const res = await fetch('/api/migrate-legacy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `마이그레이션 실패: ${res.statusText}`);
    }
    return data;
  },

  async importLegacyData({ items = [], options = [] }) {
    const res = await fetch('/api/migrate-legacy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, options })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || data.message || `데이터 가져오기 실패: ${res.statusText}`);
    }
    return data;
  },

  async restoreBackup(backupData) {
    if (!backupData || (!Array.isArray(backupData.items) && !Array.isArray(backupData.options))) {
      throw new Error('올바른 백업 파일 형식이 아닙니다 (items 또는 options 배열 누락).');
    }
    return this.importLegacyData({
      items: backupData.items || [],
      options: backupData.options || []
    });
  },

  // Realtime Server-Sent Events (SSE) synchronization
  subscribeRealtime(onMessage) {
    try {
      const eventSource = new EventSource('/api/realtime');

      eventSource.addEventListener('PB_CONNECT', async (e) => {
        try {
          const { clientId } = JSON.parse(e.data);
          // Subscribe to all changes in items and options collections
          await fetch('/api/realtime', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              clientId,
              subscriptions: ['items/*', 'options/*']
            })
          });
          console.log('[PocketBase SSE] Realtime sync connected!');
        } catch (err) {
          console.warn('[PocketBase SSE] Subscription setup error:', err);
        }
      });

      eventSource.addEventListener('message', (e) => {
        try {
          const data = JSON.parse(e.data);
          if (onMessage) onMessage(data);
        } catch (err) {
          console.error('[PocketBase SSE] Message parse error:', err);
        }
      });

      eventSource.onerror = (err) => {
        console.warn('[PocketBase SSE] Connection error, reconnecting...', err);
      };

      return () => {
        eventSource.close();
      };
    } catch (err) {
      console.warn('[PocketBase SSE] Realtime not available:', err);
      return () => {};
    }
  }
};
