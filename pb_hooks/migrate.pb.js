/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Legacy Data Migration & Option Harvesting
 * Handles importing items and options from the previous version of ExpenseTracker (SQLite & CSV),
 * with automatic harvesting of all categories/options used in any expense item.
 */

routerAdd("POST", "/api/migrate-legacy", (e) => {
  try {
    const data = e.requestInfo().body || {};
    let itemsToImport = data.items || [];
    let optionsToImport = data.options || [];

    // 1. If path is provided or searching candidates
    if (data.path || (!itemsToImport.length && !optionsToImport.length)) {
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
has_items = conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='items'").fetchone()
has_opts = conn.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='options'").fetchone()
items = [dict(r) for r in conn.execute('SELECT country, date, kind, method, owner, price, memo FROM items').fetchall()] if has_items else []
options = [dict(r) for r in conn.execute('SELECT category, option FROM options').fetchall()] if has_opts else []

# Automatically harvest all distinct options used in items
for it in items:
    for cat, key in [('Country', 'country'), ('Kind', 'kind'), ('Method', 'method'), ('Owner', 'owner')]:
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
      if (item.country && String(item.country).trim()) {
        optionsToImport.push({ category: "Country", option: String(item.country).trim() });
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

    const itemsCollection = $app.findCollectionByNameOrId("items");
    const optionsCollection = $app.findCollectionByNameOrId("options");

    let itemsMigrated = 0;
    let skippedDuplicates = 0;

    const parseNum = (val) => {
      if (typeof val === "number") return val;
      if (!val) return 0;
      return String(val)
        .trim()
        .split(/\s+/)
        .map((v) => Number.parseFloat(v) || 0)
        .reduce((acc, v) => acc + v, 0);
    };

    // 3. Migrate Items with duplicate prevention
    for (const item of itemsToImport) {
      const dateVal = String(item.date || "").trim();
      const priceVal = parseNum(item.price);
      const ownerVal = String(item.owner || "").trim();
      const memoVal = String(item.memo || "").trim();

      // Check if duplicate exists
      const existing = arrayOf(new DynamicModel({ id: "" }));
      $app.db()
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

      const rec = new Record(itemsCollection, {
        country: item.country ? item.country.charAt(0).toUpperCase() + item.country.slice(1) : "",
        date: dateVal || new Date().toISOString().split("T")[0],
        kind: item.kind ? item.kind.charAt(0).toUpperCase() + item.kind.slice(1) : "",
        method: item.method ? item.method.charAt(0).toUpperCase() + item.method.slice(1) : "",
        owner: ownerVal,
        price: priceVal,
        memo: memoVal
      });

      $app.save(rec);
      itemsMigrated++;
    }

    // 4. Migrate Options with normalization and duplicate check
    let optionsMigrated = 0;
    for (const opt of optionsToImport) {
      if (!opt.category || !opt.option) continue;

      const rawCat = String(opt.category).trim();
      const category = rawCat.charAt(0).toUpperCase() + rawCat.slice(1).toLowerCase();
      const option = String(opt.option).trim();

      const existingOpt = arrayOf(new DynamicModel({ id: "" }));
      $app.db()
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
        $app.save(rec);
        optionsMigrated++;
      }
    }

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
