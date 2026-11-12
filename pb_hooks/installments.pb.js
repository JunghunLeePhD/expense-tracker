/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Installments
 */

routerAdd("POST", "/api/installments", (e) => {
  try {
    const body = e.requestInfo().body || {};
    const { 
        totalPrice, monthlyPrice, months, date, 
        currency, kind, method, owner, memo 
    } = body;

    const nMonths = parseInt(months);
    const nTotal = parseFloat(totalPrice);
    const nMonthly = parseFloat(monthlyPrice);

    if (isNaN(nMonths) || nMonths < 2) return e.json(400, { error: "개월수는 2 이상이어야 합니다." });
    if (isNaN(nTotal) || nTotal <= 0) return e.json(400, { error: "유효한 총 금액을 입력하세요." });
    
    // Calculate first month price
    const firstMonthPrice = Math.round((nTotal - nMonthly * (nMonths - 1)) * 100) / 100;
    if (firstMonthPrice < 0) return e.json(400, { error: "총 금액이 할부금 총합보다 작습니다." });

    const groupId = "inst_" + $security.randomString(12);
    const itemsCollection = $app.findCollectionByNameOrId("items");

    const createdItems = [];

    $app.runInTransaction((txApp) => {
        for (let i = 0; i < nMonths; i++) {
            // Compute date
            const d = new Date(date);
            d.setMonth(d.getMonth() + i);
            const dateStr = d.toISOString().split('T')[0];

            const price = (i === 0) ? firstMonthPrice : nMonthly;
            const installmentMemo = memo ? `${memo} (${i + 1}/${nMonths})` : `할부 (${i + 1}/${nMonths})`;

            const rec = new Record(itemsCollection, {
                currency,
                country: currency,
                date: dateStr,
                kind,
                method,
                owner,
                price,
                memo: installmentMemo,
                installment_group: groupId,
                installment_index: i + 1,
                installment_total: nMonths,
                installment_total_price: nTotal
            });
            txApp.save(rec);
            createdItems.push(rec);
        }
    });

    return e.json(200, { success: true, groupId, items: createdItems });
  } catch (err) {
    return e.json(500, { success: false, error: String(err) });
  }
});

routerAdd("POST", "/api/installments/delete", (e) => {
  try {
    const body = e.requestInfo().body || {};
    const { groupId, scope, fromIndex } = body; // scope: 'single' | 'remaining' | 'all'

    if (!groupId) return e.json(400, { error: "groupId가 필요합니다." });

    let deletedCount = 0;
    $app.runInTransaction((txApp) => {
        let filter = `installment_group = '${groupId}'`;
        if (scope === 'remaining') filter += ` && installment_index >= ${fromIndex}`;

        const records = txApp.findRecordsByFilter("items", filter);
        for (const rec of records) {
            txApp.delete(rec);
            deletedCount++;
        }
    });

    return e.json(200, { success: true, deletedCount });
  } catch (err) {
    return e.json(500, { success: false, error: String(err) });
  }
});
