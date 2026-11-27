/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Data Deletion and Factory Reset
 * - mode: 'clear_items' -> Deletes all expense items, preserves custom category options
 * - mode: 'reset_all'   -> Deletes all expense items and resets category options to default seed values
 */

routerAdd("POST", "/api/reset-data", (e) => {
  try {
    const pbShared = require(__hooks + "/pb_shared.js");
    let body = {};
    try {
      body = e.requestInfo().body || {};
    } catch (_) {}

    const mode = body.mode || "clear_items";

    let countBefore = 0;
    try {
      const countModel = new DynamicModel({ total: 0 });
      $app.db().newQuery("SELECT count(*) as total FROM items").one(countModel);
      countBefore = countModel.total || 0;
    } catch (_) {}

    $app.db().newQuery("DELETE FROM items").execute();

    let optionsReset = false;
    if (mode === "reset_all") {
      $app.db().newQuery("DELETE FROM options").execute();
      const optionsCollection = $app.findCollectionByNameOrId("options");

      const catCounters = {};
      for (const opt of pbShared.DEFAULT_FACTORY_OPTIONS) {
        const normCat = String(opt.category || "").toLowerCase();
        catCounters[normCat] = (catCounters[normCat] || 0) + 1;
        const rec = new Record(optionsCollection, {
          ...opt,
          sort_order: catCounters[normCat]
        });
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
