/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Items Collection
 * Handles arithmetic price inputs and validations
 */

function normalizeCancellationFields(record) {
  const pbShared = require(__hooks + "/pb_shared.js");
  const rawPrice = record.get("price");
  let numericPrice = typeof rawPrice === "string"
    ? pbShared.parsePrice(rawPrice)
    : (Number(rawPrice) || 0);

  const isCancellation = Boolean(record.get("is_cancellation")) || numericPrice < 0;
  if (isCancellation) {
    numericPrice = numericPrice === 0 ? 0 : -Math.abs(numericPrice);
  }

  record.set("price", numericPrice);
  record.set("is_cancellation", isCancellation);
}

onRecordCreate((e) => {
  normalizeCancellationFields(e.record);
  return e.next();
}, "items");

onRecordUpdate((e) => {
  normalizeCancellationFields(e.record);
  return e.next();
}, "items");
