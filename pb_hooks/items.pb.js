/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Items Collection
 * Handles arithmetic price inputs and validations
 */

onRecordCreate((e) => {
  const priceVal = e.record.get("price");
  if (typeof priceVal === "string") {
    const pbShared = require(__hooks + "/pb_shared.js");
    e.record.set("price", pbShared.parsePrice(priceVal));
  }
  return e.next();
}, "items");

onRecordUpdate((e) => {
  const priceVal = e.record.get("price");
  if (typeof priceVal === "string") {
    const pbShared = require(__hooks + "/pb_shared.js");
    e.record.set("price", pbShared.parsePrice(priceVal));
  }
  return e.next();
}, "items");
