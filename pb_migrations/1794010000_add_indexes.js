/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const addMissingIndexes = (collection, desiredIndexes) => {
    if (!collection) return;
    const existing = Array.isArray(collection.indexes) ? [...collection.indexes] : [];
    let changed = false;

    for (const idx of desiredIndexes) {
      const match = /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-zA-Z0-9_]+)`?/i.exec(idx);
      const idxName = match ? match[1].toLowerCase() : "";
      const alreadyExists = existing.some((e) =>
        idxName ? String(e).toLowerCase().includes(idxName) : e === idx
      );
      if (!alreadyExists) {
        existing.push(idx);
        changed = true;
      }
    }

    if (changed) {
      collection.indexes = existing;
      app.save(collection);
    }
  };

  const items = app.findCollectionByNameOrId("items");
  addMissingIndexes(items, [
    "CREATE INDEX `idx_items_date` ON `items` (`date` DESC)",
    "CREATE INDEX `idx_items_installment_group` ON `items` (`installment_group`, `installment_index`)",
    "CREATE INDEX `idx_items_kind` ON `items` (`kind`)",
    "CREATE INDEX `idx_items_owner` ON `items` (`owner`)"
  ]);

  const options = app.findCollectionByNameOrId("options");
  addMissingIndexes(options, [
    "CREATE INDEX `idx_options_cat_opt` ON `options` (`category`, `option`)"
  ]);
}, (app) => {
  const removeIndexes = (collection, namesToRemove) => {
    if (!collection || !Array.isArray(collection.indexes)) return;
    const lowerNames = namesToRemove.map((n) => n.toLowerCase());
    const filtered = collection.indexes.filter((idx) => {
      const lower = String(idx).toLowerCase();
      return !lowerNames.some((n) => lower.includes(n));
    });
    if (filtered.length !== collection.indexes.length) {
      collection.indexes = filtered;
      app.save(collection);
    }
  };

  removeIndexes(app.findCollectionByNameOrId("items"), [
    "idx_items_date",
    "idx_items_installment_group",
    "idx_items_kind",
    "idx_items_owner"
  ]);

  removeIndexes(app.findCollectionByNameOrId("options"), [
    "idx_options_cat_opt"
  ]);
});
