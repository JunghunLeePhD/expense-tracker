/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Items Collection
 */
onRecordCreate((e) => {
  const priceVal = e.record.get("price");
  if (typeof priceVal === "string") {
    const sum = priceVal
      .trim()
      .split(/\s+/)
      .map((val) => Number.parseFloat(val) || 0)
      .reduce((acc, val) => acc + val, 0);
    e.record.set("price", sum);
  }
  return e.next();
}, "items");

onRecordUpdate((e) => {
  const priceVal = e.record.get("price");
  if (typeof priceVal === "string") {
    const sum = priceVal
      .trim()
      .split(/\s+/)
      .map((val) => Number.parseFloat(val) || 0)
      .reduce((acc, val) => acc + val, 0);
    e.record.set("price", sum);
  }
  return e.next();
}, "items");
