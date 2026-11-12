/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Items Collection
 * Handles arithmetic price inputs and validations
 */
function parsePrice(val) {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  return String(val)
    .trim()
    .split(/\s+/)
    .map((v) => Number.parseFloat(v.replace(/,/g, '')) || 0)
    .reduce((acc, v) => acc + v, 0);
}

onRecordCreate((e) => {
  const priceVal = e.record.get("price");
  if (typeof priceVal === "string") {
    e.record.set("price", parsePrice(priceVal));
  }
  return e.next();
}, "items");

onRecordUpdate((e) => {
  const priceVal = e.record.get("price");
  if (typeof priceVal === "string") {
    e.record.set("price", parsePrice(priceVal));
  }
  return e.next();
}, "items");
