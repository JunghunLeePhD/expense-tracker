/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Installments (할부)
 * - POST /api/installments: Atomically creates N monthly records in a transaction
 * - POST /api/installments/delete: Scoped deletion ('single' | 'remaining' | 'all')
 *
 * Note: PocketBase executes routerAdd callbacks in isolated Goja VM scopes,
 * so helper functions must be defined inside each handler.
 */

routerAdd("POST", "/api/installments", (e) => {
  const parseInstallmentPrice = (val) => {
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
  };

  const addMonthsClamped = (dateStr, monthOffset) => {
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
  };

  try {
    const body = e.requestInfo().body || {};
    const {
      totalPrice,
      firstMonthPrice: rawFirstMonthPrice,
      monthlyPrice,
      months,
      date,
      currency,
      country,
      kind,
      method,
      owner,
      memo,
      replaceItemId: rawReplaceItemId,
      ai_input: rawAiInput,
      ai_source_type: rawAiSourceType
    } = body;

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

    const replaceItemId = String(rawReplaceItemId || "").trim();
    const aiInputId = String(rawAiInput || "").trim();
    const aiSourceType = String(rawAiSourceType || "").trim();
    const nMonths = Number(months);
    const nTotal = parseInstallmentPrice(totalPrice);
    const nMonthly = parseInstallmentPrice(monthlyPrice);
    const hasExplicitFirst = rawFirstMonthPrice !== undefined && rawFirstMonthPrice !== null && String(rawFirstMonthPrice).trim() !== "";
    const parsedExplicitFirst = hasExplicitFirst ? parseInstallmentPrice(rawFirstMonthPrice) : NaN;
    const currVal = String(currency || country || "").trim();
    const baseDate = String(date || "").trim() || localToday();
    const baseMemo = String(memo || "").trim();

    if (!Number.isInteger(nMonths) || nMonths < 2 || nMonths > 120) {
      return e.json(400, { success: false, error: "개월수는 2~120 사이의 정수여야 합니다." });
    }
    if (!Number.isFinite(nTotal) || nTotal <= 0) {
      return e.json(400, { success: false, error: "유효한 총 금액을 입력하세요." });
    }
    if (!Number.isFinite(nMonthly) || nMonthly < 0) {
      return e.json(400, { success: false, error: "유효한 나머지 달 금액을 입력하세요." });
    }
    if (hasExplicitFirst && (!Number.isFinite(parsedExplicitFirst) || parsedExplicitFirst < 0)) {
      return e.json(400, { success: false, error: "유효한 첫 달 금액을 입력하세요." });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) {
      return e.json(400, { success: false, error: "유효한 날짜(YYYY-MM-DD)를 입력하세요." });
    }

    let firstMonthPrice;
    if (hasExplicitFirst) {
      firstMonthPrice = Math.round(parsedExplicitFirst * 1000000) / 1000000;
      const actualSum = Math.round((firstMonthPrice + nMonthly * (nMonths - 1)) * 1000000) / 1000000;
      if (Math.abs(actualSum - nTotal) >= 1e-6) {
        return e.json(400, { success: false, error: "할부 금액 합계가 총 금액과 일치하지 않습니다." });
      }
    } else {
      firstMonthPrice = Math.round((nTotal - nMonthly * (nMonths - 1)) * 1000000) / 1000000;
      if (firstMonthPrice < 0) {
        return e.json(400, { success: false, error: "총 금액이 나머지 달 할부금 합계보다 작습니다." });
      }
    }

    if (replaceItemId) {
      let original = null;
      try {
        original = $app.findRecordById("items", replaceItemId);
      } catch (_) {
        original = null;
      }
      if (!original) {
        return e.json(404, { success: false, error: "전환할 원본 항목을 찾을 수 없습니다." });
      }
      if (String(original.get("installment_group") || "").trim()) {
        return e.json(400, { success: false, error: "이미 할부로 등록된 항목은 전환할 수 없습니다." });
      }
    }

    const groupId = "inst_" + $security.randomString(12);
    const itemsCollection = $app.findCollectionByNameOrId("items");
    const createdItems = [];

    $app.runInTransaction((txApp) => {
      if (replaceItemId) {
        const originalInTx = txApp.findRecordById("items", replaceItemId);
        txApp.delete(originalInTx);
      }
      for (let i = 0; i < nMonths; i++) {
        const dateStr = addMonthsClamped(baseDate, i);
        const price = i === 0 ? firstMonthPrice : nMonthly;
        const installmentMemo = baseMemo
          ? `${baseMemo} (${i + 1}/${nMonths})`
          : `할부 (${i + 1}/${nMonths})`;

        const rec = new Record(itemsCollection, {
          currency: currVal,
          country: currVal,
          date: dateStr,
          kind: String(kind || ""),
          method: String(method || ""),
          owner: String(owner || ""),
          price,
          memo: installmentMemo,
          installment_group: groupId,
          installment_index: i + 1,
          installment_total: nMonths,
          installment_total_price: nTotal,
          ai_input: aiInputId,
          ai_source_type: aiSourceType
        });
        txApp.save(rec);
        createdItems.push(rec);
      }
      if (aiInputId) {
        try {
          const aiRec = txApp.findRecordById("ai_inputs", aiInputId);
          if (aiRec && String(aiRec.get("status") || "") !== "saved") {
            aiRec.set("status", "saved");
            txApp.save(aiRec);
          }
        } catch (_) {}
      }
    });

    return e.json(200, {
      success: true,
      groupId,
      firstMonthPrice,
      monthlyPrice: nMonthly,
      months: nMonths,
      totalPrice: nTotal,
      replacedItemId: replaceItemId || null,
      items: createdItems
    });
  } catch (err) {
    return e.json(500, { success: false, error: String(err) });
  }
});

routerAdd("POST", "/api/installments/delete", (e) => {
  try {
    const body = e.requestInfo().body || {};
    const { id, groupId, scope = "single", fromIndex } = body;

    if (!["single", "remaining", "all"].includes(scope)) {
      return e.json(400, { success: false, error: "유효하지 않은 삭제 범위입니다." });
    }

    if (scope === "single") {
      if (!id && !groupId) {
        return e.json(400, { success: false, error: "삭제할 항목 id가 필요합니다." });
      }
    } else if (!groupId) {
      return e.json(400, { success: false, error: "groupId가 필요합니다." });
    }

    if (scope === "remaining" && (!Number.isInteger(Number(fromIndex)) || Number(fromIndex) < 1)) {
      return e.json(400, { success: false, error: "유효한 fromIndex가 필요합니다." });
    }

    let deletedCount = 0;
    $app.runInTransaction((txApp) => {
      let records = [];
      if (scope === "single") {
        if (id) {
          try {
            const rec = txApp.findRecordById("items", String(id));
            if (rec) records = [rec];
          } catch (_) {
            records = [];
          }
        } else {
          records = txApp.findRecordsByFilter(
            "items",
            "installment_group = {:groupId} && installment_index = {:fromIndex}",
            "+installment_index",
            0,
            0,
            { groupId: String(groupId), fromIndex: Number(fromIndex) }
          );
        }
      } else if (scope === "remaining") {
        records = txApp.findRecordsByFilter(
          "items",
          "installment_group = {:groupId} && installment_index >= {:fromIndex}",
          "+installment_index",
          0,
          0,
          { groupId: String(groupId), fromIndex: Number(fromIndex) }
        );
      } else {
        records = txApp.findRecordsByFilter(
          "items",
          "installment_group = {:groupId}",
          "+installment_index",
          0,
          0,
          { groupId: String(groupId) }
        );
      }

      for (const rec of records) {
        txApp.delete(rec);
        deletedCount++;
      }
    });

    return e.json(200, { success: true, deletedCount, scope });
  } catch (err) {
    return e.json(500, { success: false, error: String(err) });
  }
});
