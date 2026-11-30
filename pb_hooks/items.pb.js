/// <reference path="../pb_data/types.d.ts" />

/**
 * PocketBase JS Hook for Items Collection
 * Handles arithmetic price inputs and validations
 */

onRecordCreate((e) => {
  const pbShared = require(__hooks + "/pb_shared.js");
  pbShared.normalizeCancellationFields(e.record);
  return e.next();
}, "items");

onRecordUpdate((e) => {
  const pbShared = require(__hooks + "/pb_shared.js");
  pbShared.normalizeCancellationFields(e.record);
  return e.next();
}, "items");
