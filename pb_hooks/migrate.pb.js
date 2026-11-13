/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Legacy Data Migration & Option Harvesting
 * Handles importing items and options from the previous version of ExpenseTracker (SQLite & CSV),
 * with automatic harvesting of all categories/options used in any expense item.
 */

routerAdd("POST", "/api/migrate-legacy", (e) => {
  try {
    let data = {};
    try {
      data = e.requestInfo().body || {};
    } catch (_) {}

    let itemsToImport = Array.isArray(data.items) ? data.items : [];
    let optionsToImport = Array.isArray(data.options) ? data.options : [];
    let uploadedFilename = "";

    // 0. Check for uploaded database file via multipart/form-data (Drag & Drop or File Input)
    let uploadedFiles = [];
    try {
      uploadedFiles = e.findUploadedFiles("file");
      if (!uploadedFiles || uploadedFiles.length === 0) {
        uploadedFiles = e.findUploadedFiles("db");
      }
    } catch (_) {}

    const hasUploadedFile = uploadedFiles && uploadedFiles.length > 0;

    if (hasUploadedFile) {
      const file = uploadedFiles[0];
      uploadedFilename = file.originalName || file.name || "db.sqlite";
      const tempDir = $os.tempDir();
      const safeSuffix = $security.randomString(8);
      const tempFilename = "upload_" + safeSuffix + "_" + (file.name || "db.sqlite");
      const tempPath = $filepath.join(tempDir, tempFilename);

      const fsys = $filesystem.local(tempDir);
      try {
        fsys.uploadFile(file, tempFilename);
      } finally {
        try { fsys.close(); } catch (_) {}
      }

      try {
        const pyScript = `
import sqlite3, json, sys, os
path = sys.argv[1]
if not os.path.exists(path):
    print(json.dumps({'error': '업로드된 임시 데이터베이스 파일을 찾을 수 없습니다.'}))
    sys.exit(0)

try:
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    cur = conn.cursor()
    tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
    has_items = 'items' in tables
    has_opts = 'options' in tables

    if not has_items and not has_opts:
        print(json.dumps({'error': '유효한 SQLite 데이터베이스이지만 items 또는 options 테이블이 없습니다. (발견된 테이블: ' + (', '.join(tables) if tables else '없음') + ')'}))
        sys.exit(0)

    items = []
    if has_items:
        cols = [c[1] for c in cur.execute("PRAGMA table_info(items)").fetchall()]
        wanted = ['currency', 'country', 'date', 'kind', 'method', 'owner', 'price', 'memo',
                  'installment_group', 'installment_index', 'installment_total', 'installment_total_price']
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
            rows = cur.execute("SELECT category, option FROM options").fetchall()
            for r in rows:
                cat = str(r['category']).strip()
                if cat.lower() == 'country':
                    cat = 'Currency'
                options.append({'category': cat, 'option': str(r['option']).strip()})

    # Automatically harvest all distinct options used in items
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
        const cmd = $os.cmd("python3", "-c", pyScript, tempPath);
        const out = toString(cmd.output());
        if (!out || !out.trim().startsWith("{")) {
          return e.json(400, {
            success: false,
            error: "SQLite 파일을 분석하는 중 오류가 발생했습니다. 올바른 SQLite 데이터베이스 파일인지 확인해 주세요."
          });
        }
        const extracted = JSON.parse(out);
        if (extracted.error) {
          return e.json(400, {
            success: false,
            error: extracted.error
          });
        }
        itemsToImport = itemsToImport.concat(extracted.items || []);
        optionsToImport = optionsToImport.concat(extracted.options || []);
      } finally {
        try {
          $os.remove(tempPath);
        } catch (_) {}
      }
    }
    // 1. If path is provided or searching candidates (CLI or startup migration)
    else if (data.path || (!itemsToImport.length && !optionsToImport.length)) {
      const candidates = [
        data.path,
        "./data/db.sqlite",
        "/pb/data/db.sqlite",
        "/workspace/data/db.sqlite",
        "../data/db.sqlite"
      ].filter(Boolean);

      let extracted = null;
      let usedPath = "";

      for (const p of candidates) {
        try {
          const pyScript = `
import sqlite3, json, sys, os
path = sys.argv[1]
if not os.path.exists(path):
    sys.exit(1)
conn = sqlite3.connect(path)
conn.row_factory = sqlite3.Row
cur = conn.cursor()
tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
has_items = 'items' in tables
has_opts = 'options' in tables

items = []
if has_items:
    cols = [c[1] for c in cur.execute("PRAGMA table_info(items)").fetchall()]
    wanted = ['currency', 'country', 'date', 'kind', 'method', 'owner', 'price', 'memo',
              'installment_group', 'installment_index', 'installment_total', 'installment_total_price']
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
        rows = cur.execute("SELECT category, option FROM options").fetchall()
        for r in rows:
            cat = str(r['category']).strip()
            if cat.lower() == 'country':
                cat = 'Currency'
            options.append({'category': cat, 'option': str(r['option']).strip()})

# Automatically harvest all distinct options used in items
for it in items:
    for cat, key in [('Currency', 'currency'), ('Kind', 'kind'), ('Method', 'method'), ('Owner', 'owner')]:
        val = it.get(key)
        if val and str(val).strip():
            options.append({'category': cat, 'option': str(val).strip()})

conn.close()
print(json.dumps({'items': items, 'options': options}))
`;
          const cmd = $os.cmd("python3", "-c", pyScript, p);
          const out = toString(cmd.output());
          if (out && out.trim().startsWith("{")) {
            extracted = JSON.parse(out);
            usedPath = p;
            break;
          }
        } catch (err) {
          // continue checking next candidate
        }
      }

      if (extracted) {
        itemsToImport = itemsToImport.concat(extracted.items || []);
        optionsToImport = optionsToImport.concat(extracted.options || []);
      } else if (data.path) {
        return e.json(400, {
          success: false,
          error: `지정된 경로에서 유효한 SQLite 데이터베이스를 찾을 수 없습니다: ${data.path}`
        });
      }
    }

    // 2. Also harvest any options directly from itemsToImport in memory (for CSV or direct API payloads)
    for (const item of itemsToImport) {
      const currVal = String(item.currency || item.country || "").trim();
      if (currVal) {
        optionsToImport.push({ category: "Currency", option: currVal });
      }
      if (item.kind && String(item.kind).trim()) {
        optionsToImport.push({ category: "Kind", option: String(item.kind).trim() });
      }
      if (item.method && String(item.method).trim()) {
        optionsToImport.push({ category: "Method", option: String(item.method).trim() });
      }
      if (item.owner && String(item.owner).trim()) {
        optionsToImport.push({ category: "Owner", option: String(item.owner).trim() });
      }
    }

    let itemsMigrated = 0;
    let skippedDuplicates = 0;
    let optionsMigrated = 0;

    const parseNum = (val) => {
      if (typeof val === "number") return val;
      if (!val) return 0;
      return String(val)
        .trim()
        .split(/\s+/)
        .map((v) => Number.parseFloat(v.replace(/,/g, "")) || 0)
        .reduce((acc, v) => acc + v, 0);
    };

    const localToday = () => {
      const now = new Date();
      return (
        String(now.getFullYear()).padStart(4, "0") +
        "-" +
        String(now.getMonth() + 1).padStart(2, "0") +
        "-" +
        String(now.getDate()).padStart(2, "0")
      );
    };

    const DEFAULT_SEED_OPTIONS = [
      { category: "Currency", option: "Korea" },
      { category: "Currency", option: "USA" },
      { category: "Currency", option: "Japan" },
      { category: "Currency", option: "Europe" },
      { category: "Country", option: "Korea" },
      { category: "Country", option: "USA" },
      { category: "Country", option: "Japan" },
      { category: "Country", option: "Europe" },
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
      { category: "Owner", option: "User" },
      { category: "Owner", option: "Me" },
      { category: "Owner", option: "Spouse" },
      { category: "Owner", option: "Child" }
    ];

    $app.runInTransaction((txApp) => {
      const itemsCollection = txApp.findCollectionByNameOrId("items");
      const optionsCollection = txApp.findCollectionByNameOrId("options");

      // 3. Migrate Items with duplicate prevention
      for (const item of itemsToImport) {
        const dateVal = String(item.date || "").trim();
        const priceVal = parseNum(item.price);
        const ownerVal = String(item.owner || "").trim();
        const memoVal = String(item.memo || "").trim();

        // Check if duplicate exists
        const existing = arrayOf(new DynamicModel({ id: "" }));
        txApp.db()
          .newQuery(
            "SELECT id FROM items WHERE date = {:date} AND price = {:price} AND owner = {:owner} AND memo = {:memo}"
          )
          .bind({
            date: dateVal,
            price: priceVal,
            owner: ownerVal,
            memo: memoVal
          })
          .all(existing);

        if (existing.length > 0) {
          skippedDuplicates++;
          continue;
        }

        const currVal = String(item.currency || item.country || "").trim();
        const kindVal = String(item.kind || "").trim();
        const methodVal = String(item.method || "").trim();
        const instGroupVal = String(item.installment_group || "").trim();

        const recordData = {
          currency: currVal ? currVal.charAt(0).toUpperCase() + currVal.slice(1) : "",
          country: currVal ? currVal.charAt(0).toUpperCase() + currVal.slice(1) : "",
          date: dateVal || localToday(),
          kind: kindVal ? kindVal.charAt(0).toUpperCase() + kindVal.slice(1) : "",
          method: methodVal ? methodVal.charAt(0).toUpperCase() + methodVal.slice(1) : "",
          owner: ownerVal,
          price: priceVal,
          memo: memoVal
        };

        if (instGroupVal) {
          recordData.installment_group = instGroupVal;
          recordData.installment_index = Number(item.installment_index) || 0;
          recordData.installment_total = Number(item.installment_total) || 0;
          recordData.installment_total_price = parseNum(item.installment_total_price);
        }

        const rec = new Record(itemsCollection, recordData);
        txApp.save(rec);
        itemsMigrated++;
      }

      // 4. If the migrant brings options, remove the initial seed/default options
      if (optionsToImport && optionsToImport.length > 0) {
        for (const defOpt of DEFAULT_SEED_OPTIONS) {
          txApp.db()
            .newQuery(
              "DELETE FROM options WHERE LOWER(category) = LOWER({:cat}) AND LOWER(option) = LOWER({:opt})"
            )
            .bind({ cat: defOpt.category, opt: defOpt.option })
            .execute();
        }
      }

      // 5. Migrate Options with in-memory deduplication, normalization, and DB duplicate check
      const seenOptionKeys = new Set();
      for (const opt of optionsToImport) {
        if (!opt.category || !opt.option) continue;

        let rawCat = String(opt.category).trim();
        if (rawCat.toLowerCase() === 'country') {
          rawCat = 'Currency';
        }
        const category = rawCat.charAt(0).toUpperCase() + rawCat.slice(1).toLowerCase();
        const option = String(opt.option).trim();
        if (!category || !option) continue;

        const optKey = `${category.toLowerCase()}::${option.toLowerCase()}`;
        if (seenOptionKeys.has(optKey)) continue;
        seenOptionKeys.add(optKey);

        const existingOpt = arrayOf(new DynamicModel({ id: "" }));
        txApp.db()
          .newQuery(
            "SELECT id FROM options WHERE LOWER(category) = LOWER({:cat}) AND LOWER(option) = LOWER({:opt})"
          )
          .bind({ cat: category, opt: option })
          .all(existingOpt);

        if (existingOpt.length === 0) {
          const rec = new Record(optionsCollection, {
            category,
            option
          });
          txApp.save(rec);
          optionsMigrated++;
        }
      }
    });

    return e.json(200, {
      success: true,
      itemsMigrated,
      optionsMigrated,
      skippedDuplicates
    });
  } catch (err) {
    return e.json(500, {
      success: false,
      error: String(err)
    });
  }
});
