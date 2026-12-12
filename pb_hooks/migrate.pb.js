/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Legacy Data Migration & Option Harvesting
 * Handles importing items and options from SQLite & CSV,
 * with automatic harvesting of all categories/options used in any expense item.
 */

routerAdd("POST", "/api/migrate-legacy", (e) => {
  try {
    const pbShared = require(__hooks + "/pb_shared.js");
    let data = {};
    try {
      data = e.requestInfo().body || {};
    } catch (_) {}

    let itemsToImport = Array.isArray(data.items) ? data.items : [];
    let optionsToImport = Array.isArray(data.options) ? data.options : [];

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
      const tempDir = $os.tempDir();
      const tempFilename = "upload_" + $security.randomString(8) + "_" + (file.name || "db.sqlite");
      const tempPath = $filepath.join(tempDir, tempFilename);

      const fsys = $filesystem.local(tempDir);
      try {
        fsys.uploadFile(file, tempFilename);
      } finally {
        try { fsys.close(); } catch (_) {}
      }

      try {
        const extracted = pbShared.extractLegacySqliteData($os, toString, tempPath, true);
        if (!extracted) {
          return e.json(400, {
            success: false,
            error: "SQLite 파일을 분석하는 중 오류가 발생했습니다. 올바른 SQLite 데이터베이스 파일인지 확인해 주세요."
          });
        }
        if (extracted.error) {
          return e.json(400, { success: false, error: extracted.error });
        }
        itemsToImport = itemsToImport.concat(extracted.items || []);
        optionsToImport = optionsToImport.concat(extracted.options || []);
      } finally {
        try { $os.remove(tempPath); } catch (_) {}
      }
    } else if (data.path || (!itemsToImport.length && !optionsToImport.length)) {
      const candidates = [
        data.path,
        "./data/db.sqlite",
        "/pb/data/db.sqlite",
        "/workspace/data/db.sqlite",
        "../data/db.sqlite"
      ].filter(Boolean);

      let extracted = null;
      for (const p of candidates) {
        try {
          const res = pbShared.extractLegacySqliteData($os, toString, p, false);
          if (res && !res.error) {
            extracted = res;
            break;
          }
        } catch (_) {}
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

    for (const item of itemsToImport) {
      const currVal = String(item.currency || item.country || "").trim();
      if (currVal) optionsToImport.push({ category: "Currency", option: currVal });
      if (item.kind && String(item.kind).trim()) optionsToImport.push({ category: "Kind", option: String(item.kind).trim() });
      if (item.method && String(item.method).trim()) optionsToImport.push({ category: "Method", option: String(item.method).trim() });
      if (item.owner && String(item.owner).trim()) optionsToImport.push({ category: "Owner", option: String(item.owner).trim() });
    }

    let itemsMigrated = 0;
    let skippedDuplicates = 0;
    let optionsMigrated = 0;

    $app.runInTransaction((txApp) => {
      const itemsCollection = txApp.findCollectionByNameOrId("items");
      const optionsCollection = txApp.findCollectionByNameOrId("options");

      for (const item of itemsToImport) {
        const dateVal = String(item.date || "").trim();
        const rawPriceVal = pbShared.parsePrice(item.price);
        const isCancellationVal = Boolean(item.is_cancellation) || rawPriceVal < 0;
        const priceVal = isCancellationVal && rawPriceVal !== 0 ? -Math.abs(rawPriceVal) : rawPriceVal;
        const ownerVal = String(item.owner || "").trim();
        const memoVal = String(item.memo || "").trim();

        const existing = arrayOf(new DynamicModel({ id: "" }));
        txApp.db()
          .newQuery("SELECT id FROM items WHERE date = {:date} AND price = {:price} AND owner = {:owner} AND memo = {:memo}")
          .bind({ date: dateVal, price: priceVal, owner: ownerVal, memo: memoVal })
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
          date: dateVal || pbShared.localToday(),
          kind: kindVal ? kindVal.charAt(0).toUpperCase() + kindVal.slice(1) : "",
          method: methodVal ? methodVal.charAt(0).toUpperCase() + methodVal.slice(1) : "",
          owner: ownerVal,
          price: priceVal,
          memo: memoVal,
          is_cancellation: isCancellationVal,
          linked_item_ids: pbShared.serializeLinkedItemIds(item.linked_item_ids),
          is_cancellation_confirmed: isCancellationVal ? Boolean(item.is_cancellation_confirmed) : false,
          is_unconfirmed: isCancellationVal ? false : Boolean(item.is_unconfirmed)
        };

        if (instGroupVal) {
          recordData.installment_group = instGroupVal;
          recordData.installment_index = Number(item.installment_index) || 0;
          recordData.installment_total = Number(item.installment_total) || 0;
          recordData.installment_total_price = pbShared.parsePrice(item.installment_total_price);
        }

        const rec = new Record(itemsCollection, recordData);
        txApp.save(rec);
        itemsMigrated++;
      }

      if (optionsToImport && optionsToImport.length > 0) {
        for (const defOpt of pbShared.DEFAULT_SEED_OPTIONS) {
          txApp.db()
            .newQuery("DELETE FROM options WHERE LOWER(category) = LOWER({:cat}) AND LOWER(option) = LOWER({:opt})")
            .bind({ cat: defOpt.category, opt: defOpt.option })
            .execute();
        }
      }

      const hasSortOrderField = Boolean(optionsCollection.fields.getByName("sort_order"));
      const maxSortOrderByCat = {};
      if (hasSortOrderField) {
        const remainingOpts = txApp.findAllRecords("options") || [];
        for (const existingRec of remainingOpts) {
          const rawExistingCat = String(existingRec.getString("category") || "").trim().toLowerCase();
          const normExistingCat = rawExistingCat === "country" ? "currency" : rawExistingCat;
          const curOrder = Number(existingRec.getInt("sort_order")) || 0;
          if (curOrder > (maxSortOrderByCat[normExistingCat] || 0)) {
            maxSortOrderByCat[normExistingCat] = curOrder;
          }
        }
      }

      const seenOptionKeys = new Set();
      for (const opt of optionsToImport) {
        if (!opt.category || !opt.option) continue;

        let rawCat = String(opt.category).trim();
        if (rawCat.toLowerCase() === "country") rawCat = "Currency";
        const category = rawCat.charAt(0).toUpperCase() + rawCat.slice(1).toLowerCase();
        const option = String(opt.option).trim();
        if (!category || !option) continue;

        const normCat = category.toLowerCase();
        const optKey = `${normCat}::${option.toLowerCase()}`;
        if (seenOptionKeys.has(optKey)) continue;
        seenOptionKeys.add(optKey);

        const incomingOrder = Number(opt.sort_order) > 0 ? Math.floor(Number(opt.sort_order)) : 0;

        const existingOpt = arrayOf(new DynamicModel({ id: "" }));
        txApp.db()
          .newQuery("SELECT id FROM options WHERE LOWER(category) = LOWER({:cat}) AND LOWER(option) = LOWER({:opt})")
          .bind({ cat: category, opt: option })
          .all(existingOpt);

        if (existingOpt.length === 0) {
          const recData = { category, option };
          if (hasSortOrderField) {
            const resolvedOrder = incomingOrder > 0 ? incomingOrder : ((maxSortOrderByCat[normCat] || 0) + 1);
            recData.sort_order = resolvedOrder;
            maxSortOrderByCat[normCat] = Math.max(maxSortOrderByCat[normCat] || 0, resolvedOrder);
          }
          const rec = new Record(optionsCollection, recData);
          txApp.save(rec);
          optionsMigrated++;
        } else if (hasSortOrderField && incomingOrder > 0) {
          const existingRec = txApp.findRecordById("options", existingOpt[0].id);
          if (existingRec && existingRec.getInt("sort_order") !== incomingOrder) {
            existingRec.set("sort_order", incomingOrder);
            txApp.save(existingRec);
          }
          maxSortOrderByCat[normCat] = Math.max(maxSortOrderByCat[normCat] || 0, incomingOrder);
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
