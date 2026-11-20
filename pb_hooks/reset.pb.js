/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Data Deletion and Factory Reset
 * - mode: 'clear_items' -> Deletes all expense items, preserves custom category options
 * - mode: 'reset_all'   -> Deletes all expense items and resets category options to default seed values
 */

routerAdd("POST", "/api/reset-data", (e) => {
  try {
    let body = {};
    try {
      body = e.requestInfo().body || {};
    } catch (_) {}

    const mode = body.mode || "clear_items"; // 'clear_items' | 'reset_all'

    // 1. Count items prior to deletion
    let countBefore = 0;
    try {
      const countModel = new DynamicModel({ total: 0 });
      $app.db().newQuery("SELECT count(*) as total FROM items").one(countModel);
      countBefore = countModel.total || 0;
    } catch (_) {}

    // 2. Delete all records from items collection and associated AI input archives
    $app.db().newQuery("DELETE FROM items").execute();
    try {
      const aiInputs = $app.findAllRecords("ai_inputs");
      for (let i = 0; i < aiInputs.length; i++) {
        $app.delete(aiInputs[i]);
      }
    } catch (_) {}

    let optionsReset = false;

    // 3. If factory reset requested, clear and re-seed default options
    if (mode === "reset_all") {
      $app.db().newQuery("DELETE FROM options").execute();

      const optionsCollection = $app.findCollectionByNameOrId("options");

      const defaultOptions = [
        // Currency
        { category: "Currency", option: "Korea" },
        { category: "Currency", option: "USA" },
        { category: "Currency", option: "Japan" },
        { category: "Currency", option: "Europe" },
        // Kind (Expense types)
        { category: "Kind", option: "Food" },
        { category: "Kind", option: "Living" },
        { category: "Kind", option: "Transport" },
        { category: "Kind", option: "Shopping" },
        { category: "Kind", option: "Utility" },
        { category: "Kind", option: "Medical" },
        { category: "Kind", option: "Etc" },
        // Method (Payment)
        { category: "Method", option: "Card" },
        { category: "Method", option: "Cash" },
        { category: "Method", option: "Transfer" },
        // Owner (Family members)
        { category: "Owner", option: "Dad" },
        { category: "Owner", option: "Mom" },
        { category: "Owner", option: "Family" },
        { category: "Owner", option: "User" }
      ];

      for (const opt of defaultOptions) {
        const rec = new Record(optionsCollection, opt);
        $app.save(rec);
      }
      optionsReset = true;
    }

    return e.json(200, {
      success: true,
      mode,
      deletedCount: countBefore,
      optionsReset,
      message: mode === "reset_all"
        ? `전체 데이터가 초기화되었습니다 (삭제된 지출: ${countBefore}건, 기본 카테고리 옵션 복원).`
        : `모든 지출 내역(${countBefore}건)이 삭제되었습니다.`
    });
  } catch (err) {
    return e.json(500, { success: false, error: String(err) });
  }
});
