/// <reference path="../pb_data/types.d.ts" />

/**
 * Shared PocketBase Goja helpers for hooks (`pb_hooks/*.pb.js` & `ai_shared.js`).
 * Loaded inside hook callbacks via `require(__hooks + "/pb_shared.js")`.
 */

function localToday() {
  const now = new Date();
  return (
    String(now.getFullYear()).padStart(4, "0") +
    "-" +
    String(now.getMonth() + 1).padStart(2, "0") +
    "-" +
    String(now.getDate()).padStart(2, "0")
  );
}

function parsePrice(val) {
  if (typeof val === "number") return val;
  if (!val) return 0;
  return String(val)
    .trim()
    .split(/\s+/)
    .map((v) => Number.parseFloat(v.replace(/,/g, "")) || 0)
    .reduce((acc, v) => acc + v, 0);
}

function parseLinkedItemIds(value) {
  let rawItems = [];
  if (Array.isArray(value)) {
    rawItems = value;
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          rawItems = parsed;
        }
      } catch {
        rawItems = trimmed.split(/[\s,;]+/);
      }
    } else {
      rawItems = trimmed.split(/[\s,;]+/);
    }
  } else if (value != null) {
    rawItems = [String(value)];
  }

  const seen = new Set();
  const result = [];
  for (const item of rawItems) {
    const id = String(item || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function serializeLinkedItemIds(value) {
  return parseLinkedItemIds(value).join(",");
}

function normalizeCancellationFields(record) {
  const rawPrice = record.get("price");
  let numericPrice = typeof rawPrice === "string"
    ? parsePrice(rawPrice)
    : (Number(rawPrice) || 0);

  const isCancellation = Boolean(record.get("is_cancellation")) || numericPrice < 0;
  if (isCancellation) {
    numericPrice = numericPrice === 0 ? 0 : -Math.abs(numericPrice);
  }

  record.set("price", numericPrice);
  if (record.collection && record.collection().fields.getByName("is_cancellation")) {
    record.set("is_cancellation", isCancellation);
  }
  if (record.collection && record.collection().fields.getByName("linked_item_ids")) {
    record.set("linked_item_ids", serializeLinkedItemIds(record.get("linked_item_ids")));
  }
  if (record.collection && record.collection().fields.getByName("is_cancellation_confirmed")) {
    record.set("is_cancellation_confirmed", isCancellation ? Boolean(record.get("is_cancellation_confirmed")) : false);
  }
  if (record.collection && record.collection().fields.getByName("is_unconfirmed")) {
    record.set("is_unconfirmed", isCancellation ? false : Boolean(record.get("is_unconfirmed")));
  }
}

function parseStrictPrice(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : NaN;
  if (val === null || val === undefined) return NaN;
  const trimmed = String(val).trim();
  if (!trimmed) return NaN;
  const parts = trimmed.split(/\s+/);
  let sum = 0;
  for (const p of parts) {
    const n = Number(p.replace(/,/g, ""));
    if (!Number.isFinite(n)) return NaN;
    sum += n;
  }
  return sum;
}

function addMonthsClamped(dateStr, monthOffset) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
  if (!match) return null;
  const origYear = Number(match[1]);
  const origMonth = Number(match[2]);
  const origDay = Number(match[3]);

  const totalMonths = origYear * 12 + (origMonth - 1) + monthOffset;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const lastDayOfTarget = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(origDay, lastDayOfTarget);

  return (
    String(targetYear).padStart(4, "0") +
    "-" +
    String(targetMonth).padStart(2, "0") +
    "-" +
    String(targetDay).padStart(2, "0")
  );
}

const DEFAULT_FACTORY_OPTIONS = [
  { category: "Currency", option: "Korea" },
  { category: "Currency", option: "USA" },
  { category: "Currency", option: "Japan" },
  { category: "Currency", option: "Europe" },
  { category: "Kind", option: "Food" },
  { category: "Kind", option: "Living" },
  { category: "Kind", option: "Transport" },
  { category: "Kind", option: "Shopping" },
  { category: "Kind", option: "Utility" },
  { category: "Kind", option: "Medical" },
  { category: "Kind", option: "Etc" },
  { category: "Method", option: "Card" },
  { category: "Method", option: "Cash" },
  { category: "Method", option: "Transfer" },
  { category: "Owner", option: "Dad" },
  { category: "Owner", option: "Mom" },
  { category: "Owner", option: "Family" },
  { category: "Owner", option: "User" }
];

const DEFAULT_SEED_OPTIONS = [
  ...DEFAULT_FACTORY_OPTIONS,
  { category: "Country", option: "Korea" },
  { category: "Country", option: "USA" },
  { category: "Country", option: "Japan" },
  { category: "Country", option: "Europe" },
  { category: "Owner", option: "Me" },
  { category: "Owner", option: "Spouse" },
  { category: "Owner", option: "Child" }
];

function extractLegacySqliteData($os, toString, dbPath, requireTables = false) {
  const pyScript = `
import sqlite3, json, sys, os
path = sys.argv[1]
require_tables = sys.argv[2] == '1'
if not os.path.exists(path):
    if require_tables:
        print(json.dumps({'error': '업로드된 임시 데이터베이스 파일을 찾을 수 없습니다.'}))
        sys.exit(0)
    sys.exit(1)

try:
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
    has_items = 'items' in tables
    has_opts = 'options' in tables

    if require_tables and not has_items and not has_opts:
        print(json.dumps({'error': '유효한 SQLite 데이터베이스이지만 items 또는 options 테이블이 없습니다. (발견된 테이블: ' + (', '.join(tables) if tables else '없음') + ')'}))
        sys.exit(0)

    items = []
    if has_items:
        cols = [c[1] for c in cur.execute("PRAGMA table_info(items)").fetchall()]
        wanted = ['currency', 'country', 'date', 'kind', 'method', 'owner', 'price', 'memo',
                  'installment_group', 'installment_index', 'installment_total', 'installment_total_price',
                  'is_cancellation', 'linked_item_ids', 'is_cancellation_confirmed', 'is_unconfirmed']
        sel_cols = [c for c in wanted if c in cols]
        if sel_cols:
            rows = cur.execute(f"SELECT {', '.join(sel_cols)} FROM items").fetchall()
            for r in rows:
                d = dict(r)
                curr = d.get('currency') or d.get('country') or ''
                d['currency'] = curr
                d['country'] = curr
                items.append(d)

    options = []
    if has_opts:
        cols = [c[1] for c in cur.execute("PRAGMA table_info(options)").fetchall()]
        if 'category' in cols and 'option' in cols:
            has_sort_order = 'sort_order' in cols
            if has_sort_order:
                rows = cur.execute("SELECT category, option, sort_order FROM options ORDER BY LOWER(category), CASE WHEN sort_order > 0 THEN sort_order ELSE 999999999 END, option").fetchall()
            else:
                rows = cur.execute("SELECT category, option FROM options").fetchall()
            for r in rows:
                cat = str(r['category']).strip()
                if cat.lower() == 'country':
                    cat = 'Currency'
                sort_val = 0
                if has_sort_order:
                    try:
                        sort_val = int(r['sort_order']) if r['sort_order'] is not None else 0
                    except Exception:
                        sort_val = 0
                options.append({'category': cat, 'option': str(r['option']).strip(), 'sort_order': sort_val})

    for it in items:
        for cat, key in [('Currency', 'currency'), ('Kind', 'kind'), ('Method', 'method'), ('Owner', 'owner')]:
            val = it.get(key)
            if val and str(val).strip():
                options.append({'category': cat, 'option': str(val).strip()})

    conn.close()
    print(json.dumps({'items': items, 'options': options}))
except Exception as ex:
    print(json.dumps({'error': f'SQLite 파일 분석 실패: {str(ex)}'}))
`;
  const cmd = $os.cmd("python3", "-c", pyScript, dbPath, requireTables ? "1" : "0");
  const out = toString(cmd.output());
  if (!out || !out.trim().startsWith("{")) {
    return null;
  }
  return JSON.parse(out);
}

function readUploadedFileBytes(uploadedFile, toBytes) {
  let reader = null;
  try {
    reader = uploadedFile.reader.open();
    return toBytes(reader);
  } finally {
    if (reader) {
      try { reader.close(); } catch (_) {}
    }
  }
}

function buildGeminiErrorResponse(e, geminiRes, model, actionLabel) {
  let errMsg = "";
  try {
    const errJson = geminiRes.json || JSON.parse(toString(geminiRes.body));
    errMsg = errJson && errJson.error && errJson.error.message ? String(errJson.error.message) : "";
  } catch (_) {}

  const suffix = errMsg ? " (" + errMsg + ")" : "";
  if (geminiRes.statusCode === 401 || geminiRes.statusCode === 403) {
    return e.json(502, {
      success: false,
      error: "Gemini API 인증에 실패했습니다. API Key를 확인해 주세요." + suffix
    });
  }
  if (geminiRes.statusCode === 429) {
    return e.json(502, {
      success: false,
      error: "Gemini API 요청 한도(Quota)를 초과했습니다. 잠시 후 다시 시도해 주세요." + suffix
    });
  }
  if (geminiRes.statusCode === 404) {
    return e.json(502, {
      success: false,
      error: "선택한 Gemini 모델(" + model + ")을 찾을 수 없습니다. 설정에서 모델을 확인해 주세요."
    });
  }
  return e.json(502, {
    success: false,
    error: actionLabel + " (HTTP " + geminiRes.statusCode + ")" + (errMsg ? ": " + errMsg : "")
  });
}

function resolveExistingPath($os, candidates, options) {
  const isDir = Boolean(options && options.isDir);
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    try {
      const info = $os.stat(candidate);
      if (info && (!isDir || info.isDir())) {
        return candidate;
      }
    } catch (_) {}
  }
  return "";
}

module.exports = {
  localToday,
  parsePrice,
  parseLinkedItemIds,
  serializeLinkedItemIds,
  normalizeCancellationFields,
  parseStrictPrice,
  addMonthsClamped,
  DEFAULT_FACTORY_OPTIONS,
  DEFAULT_SEED_OPTIONS,
  extractLegacySqliteData,
  readUploadedFileBytes,
  buildGeminiErrorResponse,
  resolveExistingPath
};
